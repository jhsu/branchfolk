#import <AppKit/AppKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

// The standalone executable can also run directly from the checkout.
uint64_t family_bundle_resources(void) {
    NSBundle *bundle = NSBundle.mainBundle;
    if (![bundle.bundlePath.pathExtension isEqualToString:@"app"]) return 0;
    return [NSFileManager.defaultManager changeCurrentDirectoryPath:bundle.resourcePath] ? 1 : 2;
}

// Sparkle is embedded only in distribution builds. Resolve it at runtime so
// ordinary Blood builds need neither the framework nor a signing identity.
@protocol BranchfolkUpdater
- (instancetype)initWithStartingUpdater:(BOOL)start updaterDelegate:(id)delegate userDriverDelegate:(id)driver;
- (IBAction)checkForUpdates:(id)sender;
@end

extern void family_install_settings(NSMenu *menu);

void family_start_updates(void) {
    family_install_settings(NSApp.mainMenu.itemArray.firstObject.submenu);
    static id<BranchfolkUpdater> controller;
    NSBundle *app = NSBundle.mainBundle;
    if (controller || ![app objectForInfoDictionaryKey:@"SUFeedURL"]) return;
    NSURL *path = [app.privateFrameworksURL URLByAppendingPathComponent:@"Sparkle.framework"];
    NSBundle *framework = [NSBundle bundleWithURL:path];
    NSError *error = nil;
    if (![framework loadAndReturnError:&error]) {
        NSLog(@"Could not load Sparkle: %@", error);
        return;
    }
    Class updater = [framework classNamed:@"SPUStandardUpdaterController"];
    controller = [(id<BranchfolkUpdater>)[updater alloc] initWithStartingUpdater:YES updaterDelegate:nil userDriverDelegate:nil];
    NSMenu *menu = NSApp.mainMenu.itemArray.firstObject.submenu;
    if (controller && menu) {
        NSMenuItem *item = [menu insertItemWithTitle:@"Check for Updates…" action:@selector(checkForUpdates:) keyEquivalent:@"" atIndex:MIN(1, menu.numberOfItems)];
        item.target = controller;
    }
}
// Direct CLI launches don't inherit the bundle icon.
void family_dock_icon(void) {
    @autoreleasepool {
        if (!NSApp || ![NSThread isMainThread]) return;
        NSImage *icon = [[NSImage alloc] initWithContentsOfFile:@"branding/branchfolk.icns"];
        if (icon) [NSApp setApplicationIconImage:icon];
#if !__has_feature(objc_arc)
        [icon release];
#endif
    }
}

static uint64_t choose_file(char *out, size_t cap, BOOL tree) {
    @autoreleasepool {
        NSOpenPanel *panel = [NSOpenPanel openPanel];
        if (tree) {
            panel.title = @"Import Tree";
            panel.prompt = @"Import";
            panel.message = @"Choose a GEDCOM or GEDZIP file.";
            NSMutableArray *types = [NSMutableArray array];
            for (NSString *ext in @[@"ged", @"gedcom", @"gedzip", @"gdz"]) {
                UTType *type = [UTType typeWithFilenameExtension:ext];
                if (type) [types addObject:type];
            }
            panel.allowedContentTypes = types;
        } else {
            panel.title = @"Attach media";
            panel.prompt = @"Attach";
            panel.message = @"Choose a photo, audio, video, PDF or text file up to 8 MiB.";
        }
        panel.canChooseDirectories = NO;
        panel.allowsMultipleSelection = NO;
        if ([panel runModal] != NSModalResponseOK) return 0;
        const char *path = panel.URL.fileSystemRepresentation;
        if (!path || strlen(path) > cap) return 0;
        memcpy(out, path, strlen(path));
        return strlen(path);
    }
}

uint64_t family_choose_media(char *out, size_t cap) { return choose_file(out, cap, NO); }
uint64_t family_choose_tree(char *out, size_t cap) { return choose_file(out, cap, YES); }

// The stepper provides direct year entry alongside the month grid.
@interface BranchfolkDatePicker : NSDatePicker
@end
@implementation BranchfolkDatePicker
- (void)syncFrom:(NSDatePicker *)sender {
    self.dateValue = sender.dateValue;
}
@end

uint64_t family_choose_date(const char *bytes, size_t len, char *out, size_t cap) {
    @autoreleasepool {
        NSString *text = [[NSString alloc] initWithBytes:bytes length:len encoding:NSUTF8StringEncoding];
        NSDateFormatter *format = [[NSDateFormatter alloc] init];
        format.locale = [NSLocale localeWithLocaleIdentifier:@"en_US_POSIX"];
        format.calendar = [NSCalendar calendarWithIdentifier:NSCalendarIdentifierGregorian];
        NSDate *date = nil;
        for (NSString *pattern in @[@"d MMM yyyy", @"yyyy-MM-dd", @"MMM yyyy", @"yyyy"]) {
            format.dateFormat = pattern;
            date = [format dateFromString:text];
            if (date) break;
        }
        format.dateFormat = @"d MMM yyyy";
        NSAlert *alert = [[NSAlert alloc] init];
        alert.messageText = @"Choose a date";
        [alert addButtonWithTitle:@"Use Date"];
        [alert addButtonWithTitle:@"Cancel"].keyEquivalent = @"\033";
        BranchfolkDatePicker *grid = [[BranchfolkDatePicker alloc] init];
        BranchfolkDatePicker *entry = [[BranchfolkDatePicker alloc] init];
        for (BranchfolkDatePicker *picker in @[grid, entry]) {
            picker.datePickerStyle = picker == grid ? NSDatePickerStyleClockAndCalendar : NSDatePickerStyleTextFieldAndStepper;
            picker.datePickerElements = NSDatePickerElementFlagYearMonthDay;
            picker.calendar = format.calendar;
            picker.timeZone = format.timeZone;
            picker.minDate = [format dateFromString:@"1 JAN 0001"];
            picker.maxDate = [format dateFromString:@"31 DEC 9999"];
            picker.dateValue = date ?: [NSDate date];
            picker.target = picker == grid ? entry : grid;
            picker.action = @selector(syncFrom:);
            [picker sizeToFit];
        }
        NSStackView *stack = [NSStackView stackViewWithViews:@[entry, grid]];
        stack.orientation = NSUserInterfaceLayoutOrientationVertical;
        stack.alignment = NSLayoutAttributeCenterX;
        stack.spacing = 10;
        [stack setFrameSize:stack.fittingSize];
        alert.accessoryView = stack;
        alert.window.initialFirstResponder = entry;
        uint64_t result = 0;
        if ([alert runModal] == NSAlertFirstButtonReturn) {
            NSString *value = [[format stringFromDate:entry.dateValue] uppercaseStringWithLocale:format.locale];
            NSData *encoded = [value dataUsingEncoding:NSUTF8StringEncoding];
            if (encoded.length <= cap) {
                result = encoded.length;
                [encoded getBytes:out length:result];
            }
        }
#if !__has_feature(objc_arc)
        [alert release];
        [entry release];
        [grid release];
        [format release];
        [text release];
#endif
        return result;
    }
}
