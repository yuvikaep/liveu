#!/usr/bin/env python3
"""Bake the operator's HTTPS connection service into both app targets."""
import argparse, plistlib, re
from pathlib import Path
from urllib.parse import urlparse
p=argparse.ArgumentParser();p.add_argument('--url',required=True);p.add_argument('--pin',default='')
a=p.parse_args();u=urlparse(a.url)
assert u.scheme=='https' and u.hostname and u.path=='/api/join' and not u.username and not u.password and not u.query and not u.fragment,'Use an HTTPS /api/join endpoint'
assert not a.pin or re.fullmatch('[a-fA-F0-9]{64}',a.pin),'Invalid SHA256 pin'
assert a.pin or (u.port or 443) in (443,8443),'Production service must use HTTPS 443 or 8443'
root=Path(__file__).resolve().parent
for name in ['App/Info.plist','Broadcast/Info.plist']:
 f=root/name;data=plistlib.loads(f.read_bytes());data.update(ProCastJoinURL=a.url,ProCastJoinPin=a.pin.lower());f.write_bytes(plistlib.dumps(data))
print('Connection service configured for both app targets. Rebuild and install the app.')
