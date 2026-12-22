import Cocoa
import Foundation

// The local service belongs to the menu app. Never adopt or terminate another process.
final class AppDelegate: NSObject, NSApplicationDelegate {
    private var item: NSStatusItem!
    private var process: Process?
    private let status = NSMenuItem(title:"Starting…",action:nil,keyEquivalent:"")
    private var awake: NSObjectProtocol?
    private var opening = true
    private var quitting = false
    private let workspace = URL(string:"http://127.0.0.1:42420/")!
    func applicationDidFinishLaunching(_ notification: Notification) {
        item=NSStatusBar.system.statusItem(withLength:NSStatusItem.variableLength)
        item.button?.image=NSImage(systemSymbolName:"rectangle.connected.to.line.below",accessibilityDescription:"NEXSYNC")
        item.button?.title=" NEXSYNC"
        let menu=NSMenu()
        menu.autoenablesItems=false
        status.isEnabled=false
        menu.addItem(status)
        func add(_ name:String,_ action:Selector,_ shortcut:String=""){
            let row=NSMenuItem(title:name,action:action,keyEquivalent:shortcut)
            row.target=self
            menu.addItem(row)
        }
        menu.addItem(.separator())
        add("Open shared tray",#selector(openTray),"o")
        add("Copy local workspace address",#selector(copyAddress))
        add("Restart local service",#selector(restart))
        add("Open setup guide",#selector(guide))
        menu.addItem(.separator())
        add("Quit NEXSYNC",#selector(quit),"q")
        item.menu=menu
        start()
        awake=NSWorkspace.shared.notificationCenter.addObserver(forName:NSWorkspace.didWakeNotification,object:nil,queue:.main){[weak self] _ in
            self?.check()
        }
    }
    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool)->Bool {
        openTray(); return true
    }
    @objc func guide(){
        if let file=Bundle.main.url(forResource:"START-HERE",withExtension:"txt"){NSWorkspace.shared.open(file)}
    }
    @objc func copyAddress(){
        let clipboard=NSPasteboard.general
        clipboard.clearContents();clipboard.setString(workspace.absoluteString,forType:.string)
    }
    @objc func openTray(){
        guard process?.isRunning==true else { opening=true;start();return }
        if let chrome=NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.google.Chrome"){
            NSWorkspace.shared.open([workspace],withApplicationAt:chrome,configuration:NSWorkspace.OpenConfiguration(),completionHandler:nil)
        }else{ NSWorkspace.shared.open(workspace) }
    }
    func start(){
        if process?.isRunning==true{return}
        guard let folder=Bundle.main.resourceURL else{return}
        let node=folder.appendingPathComponent("node-path.txt")
        let original=(try? String(contentsOf:node,encoding:.utf8))?.trimmingCharacters(in:.whitespacesAndNewlines) ?? ""
        let candidates=[original, "/opt/homebrew/bin/node", "/usr/local/bin/node"]
        guard let path=candidates.first(where:{ $0.hasPrefix("/") && FileManager.default.isExecutableFile(atPath:$0) }) else{
            status.title="Rebuild NEXSYNC after installing Node";return
        }
        let p=Process()
        p.executableURL=URL(fileURLWithPath:path)
        p.arguments=[folder.appendingPathComponent("server.mjs").path]
        p.currentDirectoryURL=folder
        p.environment=["PATH":"/usr/bin:/bin:/usr/sbin:/sbin","HOME":NSHomeDirectory()]
        p.standardOutput=FileHandle.nullDevice
        p.standardError=FileHandle.nullDevice
        p.terminationHandler={ [weak self] child in
            DispatchQueue.main.async{
                guard let me=self,me.process===child,!me.quitting else{return}
                me.status.title="Stopped · check port 42420"
                me.process=nil
            }
        }
        do{
            try p.run()
            process=p
            status.title="Starting…"
            DispatchQueue.main.asyncAfter(deadline:.now()+0.9){[weak self] in self?.check()}
        }catch{status.title="Could not launch Node"}
    }
    func check(){
        guard let p=process,p.isRunning else{return}
        var req=URLRequest(url:workspace.appendingPathComponent("config"))
        req.timeoutInterval=2
        URLSession.shared.dataTask(with:req){ [weak self] data,_,_ in
            DispatchQueue.main.async{
                guard let me=self,me.process===p,p.isRunning else{return}
                if let data=data, let details=(try? JSONSerialization.jsonObject(with:data)) as? [String:Any],details["host"] as? Bool==true {
                    me.status.title=(details["ip"] as? String).map{"Local · "+$0} ?? "No Wi-Fi address · restart to pair"
                    if me.opening{me.opening=false;me.openTray()}
                }else{me.status.title="Check local service"}
            }
        }.resume()
    }
    func shutdown(){
        guard let child=process else{return}
        process=nil
        if child.isRunning{child.terminate();child.waitUntilExit()}
    }
    @objc func restart(){shutdown();opening=true;start()}
    @objc func quit(){NSApp.terminate(nil)}
    func applicationWillTerminate(_ notification:Notification){
        quitting=true
        if let token=awake{NSWorkspace.shared.notificationCenter.removeObserver(token)}
        shutdown()
    }
}
let application=NSApplication.shared
let delegate=AppDelegate()
application.delegate=delegate
application.setActivationPolicy(.accessory)
application.run()
