// Public macOS method declarations used when cross-compiling our launcher.
// Native Apple builds use the platform headers. No SDK implementation is embedded.
typedef signed char BOOL;
typedef unsigned long NSUInteger;
typedef long NSInteger;
typedef double CGFloat;
typedef double NSTimeInterval;
#define YES ((BOOL)1)
#define NO ((BOOL)0)
#define nil ((id)0)
@class NSString, NSArray, NSDictionary, NSURL, NSError;
__attribute__((objc_root_class))
@interface NSObject
+ (instancetype)alloc;
- (instancetype)init;
- (id)retain;
- (oneway void)release;
- (id)autorelease;
@end
@interface NSString : NSObject
- (NSString *)stringByAppendingPathComponent:(NSString *)component;
@end
@interface NSArray : NSObject
+ (instancetype)arrayWithObjects:(const id [])objects count:(NSUInteger)count;
@end
@interface NSDictionary : NSObject
+ (instancetype)dictionaryWithObjects:(const id [])objects forKeys:(const id [])keys count:(NSUInteger)count;
@end
@interface NSURL : NSObject
+ (instancetype)URLWithString:(NSString *)string;
+ (instancetype)fileURLWithPath:(NSString *)string;
@end
@interface NSBundle : NSObject
+ (instancetype)mainBundle;
- (NSString *)resourcePath;
- (NSString *)executablePath;
- (NSString *)bundlePath;
@end
@interface NSError : NSObject
- (NSString *)localizedDescription;
@end
@interface NSTask : NSObject
- (void)setExecutableURL:(NSURL *)url;
- (void)setArguments:(NSArray *)arguments;
- (void)setEnvironment:(NSDictionary *)environment;
- (BOOL)launchAndReturnError:(NSError **)error;
- (BOOL)isRunning;
- (void)terminate;
- (void)waitUntilExit;
- (int)terminationStatus;
@end
extern NSString *NSHomeDirectory(void);
@class NSMenu;
@interface NSMenuItem : NSObject
- (instancetype)initWithTitle:(NSString *)title action:(SEL)action keyEquivalent:(NSString *)key;
- (void)setEnabled:(BOOL)enabled;
- (void)setTitle:(NSString *)title;
- (void)setTarget:(id)target;
+ (instancetype)separatorItem;
@end
@interface NSMenu : NSObject
- (instancetype)initWithTitle:(NSString *)title;
- (void)addItem:(NSMenuItem *)item;
- (void)setAutoenablesItems:(BOOL)enable;
@end
@interface NSStatusBarButton : NSObject
- (void)setTitle:(NSString *)title;
@end
@interface NSStatusItem : NSObject
- (NSStatusBarButton *)button;
- (void)setMenu:(NSMenu *)menu;
@end
@interface NSStatusBar : NSObject
+ (instancetype)systemStatusBar;
- (NSStatusItem *)statusItemWithLength:(CGFloat)length;
@end
@interface NSWorkspace : NSObject
+ (instancetype)sharedWorkspace;
- (BOOL)openURL:(NSURL *)url;
@end
@interface NSApplication : NSObject
+ (instancetype)sharedApplication;
- (void)setDelegate:(id)delegate;
- (BOOL)setActivationPolicy:(NSInteger)policy;
- (void)run;
- (void)terminate:(id)sender;
@end
@class NSNotification;
@interface NSTimer : NSObject
+ (instancetype)scheduledTimerWithTimeInterval:(NSTimeInterval)seconds target:(id)obj selector:(SEL)selector userInfo:(id)info repeats:(BOOL)repeats;
@end
