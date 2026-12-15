// Local, session-owned extended display. Resolve private classes at runtime:
// their availability on a future macOS release is not guaranteed.
#import <Foundation/Foundation.h>
#import <CoreGraphics/CoreGraphics.h>
#include <poll.h>
#include <stdio.h>
#include <unistd.h>

@protocol Descriptor
@property(strong) NSString *name;
@property(strong) dispatch_queue_t queue;
@property unsigned int vendorID;
@property unsigned int productID;
@property unsigned int serialNum;
@property unsigned int serialNumber;
@property unsigned int maxPixelsWide;
@property unsigned int maxPixelsHigh;
@property CGSize sizeInMillimeters;
@property CGPoint redPrimary;
@property CGPoint greenPrimary;
@property CGPoint bluePrimary;
@property CGPoint whitePoint;
@end
@protocol Mode
- (instancetype)initWithWidth:(unsigned int)width height:(unsigned int)height refreshRate:(double)hz;
@end
@protocol Settings
@property(strong) NSArray *modes;
@end
@protocol Display
- (instancetype)initWithDescriptor:(id)descriptor;
- (BOOL)applySettings:(id)settings;
@property(readonly) CGDirectDisplayID displayID;
@end

static int fail(const char *why) { fprintf(stderr, "%s\n", why); return 1; }

static int run(void) {
  const unsigned width = 1920, height = 1080;
  id<Descriptor> d = [NSClassFromString(@"CGVirtualDisplayDescriptor") new];
  d.name = @"Paseo Virtual Desktop";
  d.queue = dispatch_get_main_queue();
  d.vendorID = 0x5053;
  d.productID = 1;
  d.serialNum = 1;
  d.serialNumber = 1;
  d.maxPixelsWide = width;
  d.maxPixelsHigh = height;
  d.sizeInMillimeters = CGSizeMake(480, 270);
  d.redPrimary = CGPointMake(.64, .33);
  d.greenPrimary = CGPointMake(.30, .60);
  d.bluePrimary = CGPointMake(.15, .06);
  d.whitePoint = CGPointMake(.3127, .3290);
  __attribute__((objc_precise_lifetime)) id<Display> display =
      [(id<Display>)[NSClassFromString(@"CGVirtualDisplay") alloc] initWithDescriptor:d];
  id mode = [(id<Mode>)[NSClassFromString(@"CGVirtualDisplayMode") alloc]
      initWithWidth:width height:height refreshRate:60.0];
  id<Settings> settings = [NSClassFromString(@"CGVirtualDisplaySettings") new];
  if (!display || !mode || !settings) return fail("Virtual display API unavailable in this macOS session");
  settings.modes = @[mode];
  if (![display applySettings:settings]) return fail("macOS rejected virtual display settings");
  CGDirectDisplayID target = display.displayID;
  BOOL ready = NO;
  CGRect initial = CGRectZero;
  for (int ticks = 0;; ticks++) { @autoreleasepool {
    struct pollfd owner = { STDIN_FILENO, POLLIN, 0 };
    if (poll(&owner, 1, 0) > 0) return 0; // owner closed the pipe
    BOOL active = target && CGDisplayIsOnline(target) && CGDisplayIsActive(target);
    if (target && CGDisplayIsInMirrorSet(target)) return fail("Virtual display is mirrored; refusing capture");
    CGRect bounds = CGDisplayBounds(target);
    if (active && !CGRectIsEmpty(bounds)) {
      if (!ready) {
        initial = bounds;
        printf("%u\n", target); fflush(stdout); ready = YES;
      } else if (!CGRectEqualToRect(initial, bounds)) {
        return fail("Virtual display moved or resized; reconnect for correct input coordinates");
      }
    } else if (ready || ticks >= 100) return fail("Virtual display is not active");
    CFRunLoopRunInMode(kCFRunLoopDefaultMode, .05, false);
    // A command-line process may have no run-loop sources.
    usleep(50000);
  }}
}

int main(void) { @autoreleasepool {
  @try { return run(); }
  @catch (NSException *e) { return fail(e.reason.UTF8String); }
}}
