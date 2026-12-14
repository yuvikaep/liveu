import json,plistlib,re,os
from pathlib import Path
root=Path(__file__).resolve().parent
bundle=input("Unique app bundle identifier [net.procast.observer]: ").strip() or "net.procast.observer"
team=input("Apple development Team ID (10 characters): ").strip()
assert re.fullmatch(r"[A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z][A-Za-z0-9]*)+",bundle),"Invalid bundle ID"
assert re.fullmatch(r"[A-Z0-9]{10}",team),"Invalid Team ID"
group="group."+bundle
def plist(name,data):
 (root/name).write_bytes(plistlib.dumps(data))
common={"CFBundleDevelopmentRegion":"en","CFBundleExecutable":"$(EXECUTABLE_NAME)","CFBundleIdentifier":"$(PRODUCT_BUNDLE_IDENTIFIER)","CFBundleInfoDictionaryVersion":"6.0","CFBundleName":"$(PRODUCT_NAME)","CFBundleDisplayName":"$(PRODUCT_NAME)","CFBundleShortVersionString":"0.1.0","CFBundleVersion":"1","ProCastGroup":group,"ProCastJoinURL":os.environ.get("PROCAST_JOIN_URL",""),"ProCastJoinPin":os.environ.get("PROCAST_JOIN_PIN",""),"NSLocalNetworkUsageDescription":"Send your approved gameplay to the ProCast studio on your local network."}
plist("App/Info.plist",{**common,"CFBundlePackageType":"APPL","UILaunchScreen":{},"CFBundleURLTypes":[{"CFBundleURLName":bundle,"CFBundleURLSchemes":["procastios"]}],"UIApplicationSceneManifest":{"UIApplicationSupportsMultipleScenes":False}})
plist("Broadcast/Info.plist",{**common,"CFBundlePackageType":"XPC!","NSExtension":{"NSExtensionPointIdentifier":"com.apple.broadcast-services-upload","NSExtensionPrincipalClass":"$(PRODUCT_MODULE_NAME).SampleHandler","RPBroadcastProcessMode":"RPBroadcastProcessModeSampleBuffer"}})
plist("App/App.entitlements",{"com.apple.security.application-groups":[group]})
plist("Broadcast/Broadcast.entitlements",{"com.apple.security.application-groups":[group]})
objects={}
def obj(isa,**fields):
 key=f"{len(objects)+1:024X}";objects[key]={"isa":isa,**fields};return key
def ref(path,typ):
 return obj("PBXFileReference",lastKnownFileType=typ,path=path,sourceTree="<group>")
shared=ref("Shared/Connection.swift","sourcecode.swift")
app=ref("App/ProCastApp.swift","sourcecode.swift")
extension=ref("Broadcast/SampleHandler.swift","sourcecode.swift")
appprod=obj("PBXFileReference",explicitFileType="wrapper.application",path="ProCastObserver.app",sourceTree="BUILT_PRODUCTS_DIR")
extprod=obj("PBXFileReference",explicitFileType="wrapper.app-extension",path="ProCastBroadcast.appex",sourceTree="BUILT_PRODUCTS_DIR")
products=obj("PBXGroup",children=[appprod,extprod],name="Products",sourceTree="<group>")
extras=[ref(p,"text.plist.xml") for p in ["App/Info.plist","Broadcast/Info.plist","App/App.entitlements","Broadcast/Broadcast.entitlements"]]
main=obj("PBXGroup",children=[app,extension,shared,*extras,products],sourceTree="<group>")
def configs(settings):
 return obj("XCConfigurationList",buildConfigurations=[obj("XCBuildConfiguration",name=n,buildSettings={**settings,**({"SWIFT_OPTIMIZATION_LEVEL":"-Onone","DEBUG_INFORMATION_FORMAT":"dwarf"} if n=="Debug" else {"SWIFT_OPTIMIZATION_LEVEL":"-O"})}) for n in ["Debug","Release"]],defaultConfigurationIsVisible=0,defaultConfigurationName="Release")
def sources(files):
 return obj("PBXSourcesBuildPhase",buildActionMask=2147483647,files=[obj("PBXBuildFile",fileRef=f) for f in files],runOnlyForDeploymentPostprocessing=0)
base={"SDKROOT":"iphoneos","IPHONEOS_DEPLOYMENT_TARGET":"16.0","SWIFT_VERSION":"5.0","TARGETED_DEVICE_FAMILY":"1,2","DEVELOPMENT_TEAM":team,"CODE_SIGN_STYLE":"Automatic","PROCAST_GROUP":group,"CLANG_ENABLE_MODULES":"YES","SUPPORTED_PLATFORMS":"iphoneos iphonesimulator"}
ext=obj("PBXNativeTarget",buildConfigurationList=configs({**base,"PRODUCT_BUNDLE_IDENTIFIER":bundle+".broadcast","PRODUCT_NAME":"ProCastBroadcast","INFOPLIST_FILE":"Broadcast/Info.plist","CODE_SIGN_ENTITLEMENTS":"Broadcast/Broadcast.entitlements","APPLICATION_EXTENSION_API_ONLY":"YES","SKIP_INSTALL":"YES"}),buildPhases=[sources([extension,shared])],buildRules=[],dependencies=[],name="ProCastBroadcast",productName="ProCastBroadcast",productReference=extprod,productType="com.apple.product-type.app-extension")
embed=obj("PBXCopyFilesBuildPhase",buildActionMask=2147483647,dstPath="",dstSubfolderSpec=13,files=[obj("PBXBuildFile",fileRef=extprod,settings={"ATTRIBUTES":["RemoveHeadersOnCopy"]})],name="Embed App Extensions",runOnlyForDeploymentPostprocessing=0)
target=obj("PBXNativeTarget",buildConfigurationList=configs({**base,"PRODUCT_BUNDLE_IDENTIFIER":bundle,"PRODUCT_NAME":"ProCastObserver","INFOPLIST_FILE":"App/Info.plist","CODE_SIGN_ENTITLEMENTS":"App/App.entitlements"}),buildPhases=[sources([app,shared]),embed],buildRules=[],dependencies=[obj("PBXTargetDependency",target=ext)],name="ProCastObserver",productName="ProCastObserver",productReference=appprod,productType="com.apple.product-type.application")
project=obj("PBXProject",attributes={"LastUpgradeCheck":"1600","TargetAttributes":{target:{"DevelopmentTeam":team,"SystemCapabilities":{"com.apple.ApplicationGroups.iOS":{"enabled":1}}},ext:{"DevelopmentTeam":team,"SystemCapabilities":{"com.apple.ApplicationGroups.iOS":{"enabled":1}}}}},buildConfigurationList=configs({}),compatibilityVersion="Xcode 14.0",developmentRegion="en",hasScannedForEncodings=0,knownRegions=["en","Base"],mainGroup=main,productRefGroup=products,projectDirPath="",projectRoot="",targets=[target,ext])
plist("ProCastObserver.xcodeproj/project.pbxproj",{"archiveVersion":"1","classes":{},"objectVersion":"56","objects":objects,"rootObject":project})
print("Created Xcode project. Enable the matching App Group for BOTH targets under Signing & Capabilities.")
