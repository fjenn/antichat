"""python3 debug.py on|off: send what the model gets and returns to sink (port 8098). Never commit it switched on."""
import sys,os,re
p=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../../src/services/agent/AgentRunner.ts')
s=open(p).read()
s=re.sub(r"[ ]*// DEBUG-ON\n.*?// DEBUG-OFF\n","",s,flags=re.S)
if sys.argv[1]=='on':
    for a,v in (("      // Track engine failure separately so we can fully await the","turnParams"),
                ("          queue.finish();\n        })\n        .catch","{result}")):
        assert a in s; s=s.replace(a,"// DEBUG-ON\nfetch('http://localhost:8098', {method: 'POST', body: JSON.stringify(%s)}).catch(() => {});\n// DEBUG-OFF\n"%v+a,1)
open(p,'w').write(s)
