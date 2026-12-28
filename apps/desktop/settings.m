#import <AppKit/AppKit.h>

extern BOOL family_mcp_available(void);

// A raw command field takes the path verbatim. Terminal commands need one
// shell word even when the app or its data folder contains spaces or quotes.
static NSString *shellWord(NSString *value) {
    return [NSString stringWithFormat:@"'%@'",
        [value stringByReplacingOccurrencesOfString:@"'" withString:@"'\\''"]];
}

static NSArray<NSArray<NSString *> *> *setupCommands(NSString *path, NSString *root) {
    NSString *program = shellWord(path);
    NSString *env = @"";
    NSString *launch = program;
    if (root.length) {
        NSString *assignment = [@"FAMILY_DESKTOP_DATA=" stringByAppendingString:shellWord(root)];
        env = [@" --env " stringByAppendingString:assignment];
        launch = [NSString stringWithFormat:@"%@ %@", assignment, program];
    }
    NSString *suffix = [NSString stringWithFormat:@"%@ -- %@", env, program];
    NSArray *rows = @[
        @[@"Claude Code", [@"claude mcp add --scope user branchfolk-local" stringByAppendingString:suffix]],
        @[@"Codex", [@"codex mcp add branchfolk-local" stringByAppendingString:suffix]],
        @[@"OpenCode", [@"opencode mcp add branchfolk-local --global" stringByAppendingString:suffix]],
        @[@"MCP launch command", launch],
        @[@"Executable path", path]
    ];
    return root.length ? [rows arrayByAddingObject:@[@"Environment variable: FAMILY_DESKTOP_DATA", root]] : rows;
}

@interface BranchfolkSettings : NSObject
@end

@implementation BranchfolkSettings

+ (void)copyValue:(NSButton *)button {
    NSPasteboard *board = NSPasteboard.generalPasteboard;
    [board clearContents];
    button.title = [board setString:button.identifier forType:NSPasteboardTypeString] ? @"Copied" : @"Retry";
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC * 2), dispatch_get_main_queue(), ^{
        button.title = @"Copy";
    });
}

+ (void)showSettings:(id)sender {
    static NSPanel *panel;
    if (panel) {
        [panel makeKeyAndOrderFront:nil];
        return;
    }
    NSString *folder = NSBundle.mainBundle.executablePath.stringByDeletingLastPathComponent;
    NSString *path = [folder stringByAppendingPathComponent:@"branchfolk-mcp"];
    NSString *root = NSProcessInfo.processInfo.environment[@"FAMILY_DESKTOP_DATA"];
    if (root.length && !root.isAbsolutePath)
        root = [NSFileManager.defaultManager.currentDirectoryPath stringByAppendingPathComponent:root];

    NSStackView *stack = [NSStackView stackViewWithViews:@[]];
    stack.orientation = NSUserInterfaceLayoutOrientationVertical;
    stack.alignment = NSLayoutAttributeLeading;
    stack.spacing = 8;
    stack.edgeInsets = NSEdgeInsetsMake(20, 24, 24, 24);
    CGFloat width = 640;
    void (^label)(NSString *, CGFloat, BOOL) = ^(NSString *text, CGFloat size, BOOL heading) {
        NSTextField *field = [NSTextField wrappingLabelWithString:text];
        field.font = [NSFont systemFontOfSize:size weight:heading ? NSFontWeightSemibold : NSFontWeightRegular];
        if (!heading) field.textColor = NSColor.secondaryLabelColor;
        field.preferredMaxLayoutWidth = width;
        [stack addArrangedSubview:field];
        [field.widthAnchor constraintEqualToConstant:width].active = YES;
    };

    label(@"Local MCP server", 21, YES);
    if (!family_mcp_available()) {
        label(@"MCP is unavailable in this session. Open the packaged app with an unrestricted local library and close any other copy using that library.", 13, NO);
    } else {
        label(@"Keep Branchfolk open. When a client connects, approve read-only access or profile edits for all unlinked trees on this Mac.", 13, NO);
    }
    [stack setCustomSpacing:18 afterView:stack.arrangedSubviews.lastObject];
    label(@"Coding assistants", 15, YES);
    label(@"Run one command in Terminal to add branchfolk-local for your user account.", 13, NO);

    for (NSArray<NSString *> *row in setupCommands(path, root)) {
        if ([row[0] isEqualToString:@"MCP launch command"]) {
            [stack setCustomSpacing:20 afterView:stack.arrangedSubviews.lastObject];
            label(@"Manual setup", 15, YES);
            label(@"Choose stdio. For a client with a separate command field, use the executable path without quotes or arguments.", 13, NO);
        }
        NSTextField *name = [NSTextField labelWithString:row[0]];
        name.font = [NSFont systemFontOfSize:13 weight:NSFontWeightMedium];
        NSButton *copy = [NSButton buttonWithTitle:@"Copy" target:self action:@selector(copyValue:)];
        copy.identifier = row[1];
        copy.accessibilityLabel = [@"Copy " stringByAppendingString:row[0]];
        [copy.widthAnchor constraintEqualToConstant:76].active = YES;
        NSStackView *bar = [NSStackView stackViewWithViews:@[name, copy]];
        bar.distribution = NSStackViewDistributionEqualSpacing;
        [stack addArrangedSubview:bar];
        [bar.widthAnchor constraintEqualToConstant:width].active = YES;
        [stack setCustomSpacing:2 afterView:bar];

        NSTextField *code = [NSTextField wrappingLabelWithString:row[1]];
        code.selectable = YES;
        code.font = [NSFont monospacedSystemFontOfSize:12 weight:NSFontWeightRegular];
        code.lineBreakMode = NSLineBreakByWordWrapping;
        code.preferredMaxLayoutWidth = width;
        [stack addArrangedSubview:code];
        [code.widthAnchor constraintEqualToConstant:width].active = YES;
    }

    NSSize size = stack.fittingSize;
    stack.frame = NSMakeRect(0, 0, size.width, size.height);
    CGFloat height = MIN(size.height, NSScreen.mainScreen.visibleFrame.size.height - 100);
    NSScrollView *scroll = [[NSScrollView alloc] initWithFrame:NSMakeRect(0, 0, size.width, height)];
    scroll.drawsBackground = NO;
    scroll.hasVerticalScroller = height < size.height;
    if (scroll.hasVerticalScroller && scroll.scrollerStyle == NSScrollerStyleLegacy)
        [scroll setFrameSize:NSMakeSize(size.width + scroll.verticalScroller.frame.size.width, height)];
    scroll.documentView = stack;
    [stack scrollPoint:NSMakePoint(0, stack.isFlipped ? 0 : size.height)];
    panel = [[NSPanel alloc] initWithContentRect:scroll.frame
        styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable
        backing:NSBackingStoreBuffered defer:NO];
    panel.title = @"Branchfolk Settings";
    panel.releasedWhenClosed = NO;
    panel.contentView = scroll;
#if !__has_feature(objc_arc)
    [scroll release];
#endif
    [panel center];
    [panel makeKeyAndOrderFront:nil];
}
@end

void family_install_settings(NSMenu *menu) {
    NSMenuItem *settings = [menu insertItemWithTitle:@"Settings…" action:@selector(showSettings:)
                                      keyEquivalent:@"," atIndex:0];
    settings.target = BranchfolkSettings.class;
    [menu insertItem:NSMenuItem.separatorItem atIndex:1];
}
