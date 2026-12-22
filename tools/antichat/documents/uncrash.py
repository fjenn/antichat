"""Forget the crash record my force-quits leave in the simulator's app (python3 uncrash.py)."""
import json,subprocess,os
U=os.environ.get('ANTICHAT_DEVICE','023F13AE-9199-447D-A390-7CDF225FE4A3')
subprocess.run(['xcrun','simctl','terminate',U,'ai.antichat.mobile.dev'],capture_output=True)
d=subprocess.run(['xcrun','simctl','get_app_container',U,'ai.antichat.mobile.dev','data'],capture_output=True,text=True).stdout.strip()
p=d+'/Library/Application Support/ai.antichat.mobile.dev/RCTAsyncLocalStorage_V1/manifest.json'
m=json.load(open(p))
for k,v in list(m.items()):
    if k.startswith('antichat.models.load.'): print(k,str(v)[:200]); del m[k]
json.dump(m,open(p,'w'))
