// Build with -fno-objc-arc. The menu delegate and status item live for the application lifetime.
#ifdef NEXSYNC_CROSS_BUILD
#import "AppKitSubset.h"
#else
#import <Cocoa/Cocoa.h>
#endif

static NSString *resource(NSString *name) {
    return [[[NSBundle mainBundle] resourcePath] stringByAppendingPathComponent:name];
}

@interface NexsyncMenu : NSObject {
    NSStatusItem *statusItem;
    NSMenuItem *serviceStatus;
    NSTask *service;
    BOOL lastRunning;
}
@end

@implementation NexsyncMenu
- (void)addItem:(NSString *)title key:(NSString *)key selector:(SEL)selector to:(NSMenu *)menu {
    NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:title action:selector keyEquivalent:key];
    [item setTarget:self];
    [menu addItem:item];
    [item release];
}

- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    statusItem = [[[NSStatusBar systemStatusBar] statusItemWithLength:-1.0] retain];
    [[statusItem button] setTitle:@"NEXSYNC"];
    NSMenu *menu = [[NSMenu alloc] initWithTitle:@"NEXSYNC"];
    [menu setAutoenablesItems:NO];
    serviceStatus = [[NSMenuItem alloc] initWithTitle:@"Starting local workspace…" action:(SEL)0 keyEquivalent:@""];
    [serviceStatus setEnabled:NO];
    [menu addItem:serviceStatus];
    [menu addItem:[NSMenuItem separatorItem]];
    [self addItem:@"Open shared tray" key:@"o" selector:@selector(openTray:) to:menu];
    [self addItem:@"Restart service" key:@"" selector:@selector(restart:) to:menu];
    [self addItem:@"Open setup guide" key:@"" selector:@selector(guide:) to:menu];
    [menu addItem:[NSMenuItem separatorItem]];
    [self addItem:@"Quit NEXSYNC" key:@"q" selector:@selector(quit:) to:menu];
    [statusItem setMenu:menu];
    [menu release];
    [self start];
    [NSTimer scheduledTimerWithTimeInterval:3.0 target:self selector:@selector(check:) userInfo:nil repeats:YES];
}

- (void)start {
    if ([service isRunning]) return;
    [service release];
    service = [[NSTask alloc] init];
    NSString *bundle = [[NSBundle mainBundle] bundlePath];
    NSString *node = [bundle stringByAppendingPathComponent:@"Contents/MacOS/node"];
    [service setExecutableURL:[NSURL fileURLWithPath:node]];
    [service setArguments:@[resource(@"server.mjs"), @"--open"]];
    [service setEnvironment:@{@"HOME": NSHomeDirectory(), @"PATH": @"/usr/bin:/bin:/usr/sbin:/sbin"}];
    NSError *error = nil;
    if (![service launchAndReturnError:&error]) {
        [serviceStatus setTitle:[error localizedDescription]];
        lastRunning = NO;
        return;
    }
    lastRunning = YES;
    [serviceStatus setTitle:@"Local workspace running"];
}

- (void)check:(NSTimer *)timer {
    if (lastRunning && ![service isRunning]) {
        lastRunning = NO;
        [serviceStatus setTitle:@"Service stopped · check port 42420"];
    }
}

- (void)stop {
    if ([service isRunning]) {
        [service terminate];
        [service waitUntilExit];
    }
    [service release];
    service = nil;
    lastRunning = NO;
}

- (void)openTray:(id)sender {
    if (![service isRunning]) { [self start]; return; }
    // Use the same Chrome profile selected by the launcher's initial open.
    NSTask *open = [[NSTask alloc] init];
    [open setExecutableURL:[NSURL fileURLWithPath:@"/usr/bin/open"]];
    [open setArguments:@[@"-a", @"Google Chrome", @"http://127.0.0.1:42420/"]];
    NSError *error = nil;
    BOOL launched = [open launchAndReturnError:&error];
    if (launched) [open waitUntilExit];
    if (!launched || [open terminationStatus] != 0) {
        [[NSWorkspace sharedWorkspace] openURL:[NSURL URLWithString:@"http://127.0.0.1:42420/"]];
    }
    [open release];
}
- (void)restart:(id)sender { [self stop]; [self start]; }
- (void)guide:(id)sender { [[NSWorkspace sharedWorkspace] openURL:[NSURL fileURLWithPath:resource(@"START-HERE.txt")]]; }
- (void)quit:(id)sender { [[NSApplication sharedApplication] terminate:self]; }
- (void)applicationWillTerminate:(NSNotification *)notification { [self stop]; }
- (BOOL)applicationShouldHandleReopen:(NSApplication *)app hasVisibleWindows:(BOOL)visible {
    [self openTray:self]; return YES;
}
@end

int main(void) {
    @autoreleasepool {
        NSApplication *application = [NSApplication sharedApplication];
        NexsyncMenu *menu = [[NexsyncMenu alloc] init];
        [application setDelegate:(id)menu];
        [application setActivationPolicy:1];
        [application run];
        [menu release];
    }
    return 0;
}
