"""Resource-free test APK writer. Only platform attributes from this manifest are supported."""
import hashlib,io,os,struct,subprocess,sys,zipfile,xml.etree.ElementTree as ET
from pathlib import Path
P=lambda *ns: struct.pack('<'+'I'*len(ns),*ns)
H=lambda *ns: struct.pack('<'+'H'*len(ns),*ns)
L=lambda n:struct.pack('<Q',n)
def chunk(typ,header,payload):
    return H(typ,8+len(header))+P(8+len(header)+len(payload))+header+payload
def manifest(src):
    uri='http://schemas.android.com/apk/res/android'
    ns='{'+uri+'}'
    root=ET.parse(src).getroot()
    root.attrib.update({'package':'net.procast.studio',ns+'versionCode':'11',ns+'versionName':'0.5.6'})
    root.insert(0,ET.Element('uses-sdk',{ns+'minSdkVersion':'34',ns+'targetSdkVersion':'35'}))
    attrs={'label':0x01010001,'name':0x01010003,'exported':0x01010010,'minSdkVersion':0x0101020c,'versionCode':0x0101021b,'versionName':0x0101021c,'targetSdkVersion':0x01010270,'allowBackup':0x01010280,'foregroundServiceType':0x01010599,'required':0x0101028e,'scheme':0x01010027,'host':0x01010028}
    strings=list(attrs)
    def sid(s):
        if s not in strings:strings.append(s)
        return strings.index(s)
    null=0xffffffff
    line=0
    def node(kind,data):
        nonlocal line
        line+=1
        return chunk(kind,P(line,null),data)
    xmlns=P(sid("android"),sid(uri))
    def elem(e):
        records=[]
        for k,v in e.attrib.items():
            name=k.split('}')[-1]
            uriID=sid(uri) if k.startswith(ns) else null
            if uriID!=null:assert name in attrs
            raw=null
            if name in ('allowBackup','exported','required'):typ,data=18,(null if v=='true' else 0)
            elif name=='foregroundServiceType':typ,data=17,(32 if "mediaProjection" in v else 0)|(64 if "camera" in v else 0)
            elif name in ('versionCode','minSdkVersion','targetSdkVersion'):typ,data=16,int(v)
            else:typ=3;data=raw=sid(v)
            records.append((attrs.get(name,0xffffffff),P(uriID,sid(name),raw,8|(typ<<24),data)))
        tag=P(null,sid(e.tag))
        start=node(0x102,tag+H(20,20,len(records),0,0,0)+b''.join(x[1] for x in sorted(records)))
        return start+b''.join(elem(sub) for sub in e)+node(0x103,tag)
    tree=node(0x100,xmlns)+elem(root)+node(0x101,xmlns)
    data=b'';index=b''
    for s in strings:
        index+=P(len(data))
        data+=H(len(s))+s.encode("utf-16-le")+H(0)
    pool=chunk(1,P(len(strings),0,0,28+len(index),0),index+data+b'\0'*(-len(data)%4))
    return chunk(3,b'',pool+chunk(0x180,b'',P(*attrs.values()))+tree)
def pref(b):return P(len(b))+b
def digest(*sections):
    parts=[s[i:i+1048576] for s in sections for i in range(0,len(s),1048576)]
    h=lambda b:hashlib.sha256(b).digest()
    return h(b'\x5a'+P(len(parts))+b''.join(h(b'\xa5'+pref(p)) for p in parts))
def openssl(*args,stdin=None):
    return subprocess.check_output(['openssl',*map(str,args)],input=stdin)
def make(b,src,dest):
    signing=Path(os.environ["PROCAST_SIGN_DIR"]).resolve()
    cert=(signing/"observer.cer").read_bytes()
    pub=openssl("pkey","-pubin","-outform","DER",stdin=openssl("x509","-inform","DER","-pubkey","-noout",stdin=cert))
    z=io.BytesIO()
    with zipfile.ZipFile(z,'w',compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr('AndroidManifest.xml',manifest(src))
        archive.write(b/'classes.dex','classes.dex')
    raw=z.getvalue()
    pos=struct.unpack_from('<I',raw,len(raw)-6)[0]
    a,d,e=raw[:pos],raw[pos:-22],raw[-22:]
    algorithm=P(0x0103)
    signed=pref(pref(algorithm+pref(digest(a,d,e))))+pref(pref(cert))+pref(b'')
    sig=subprocess.check_output(["java",str(Path(__file__).with_name("SignData.java")),str(signing)],input=signed)
    signer=pref(signed)+pref(pref(algorithm+pref(sig)))+pref(pub)
    pair=P(0x7109871a)+pref(pref(signer))
    size=L(32+len(pair))
    block=size+L(len(pair))+pair+size+b'APK Sig Block 42'
    dest.write_bytes(a+block+d+e[:16]+P(pos+len(block))+e[20:])
    print("APK SHA-256",hashlib.sha256(dest.read_bytes()).hexdigest())
if __name__=='__main__':
    make(*map(Path,sys.argv[1:]))
