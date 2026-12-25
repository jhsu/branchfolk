#!/usr/bin/env python3
"""Run two isolated cf dev processes against the same temporary DO and R2 state."""
import hashlib, base64, io, json, os, signal, subprocess, tempfile, threading, urllib.request, urllib.error, zipfile
from pathlib import Path
from contextlib import contextmanager

os.chdir(Path(__file__).parent)
origin = 'http://127.0.0.1:8787'
cookie = ''

@contextmanager
def server(state):
    p = subprocess.Popen(['./node_modules/.bin/cf','dev','--mode','development','--','--port','8787',
                          '--ip','127.0.0.1','--persist-to',state],
                         start_new_session=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    ready = threading.Event()
    def drain():
        for line in p.stdout:
            if 'Ready on' in line: ready.set()
            if 'error' in line.lower() or 'Ready on' in line: print(line.rstrip(),flush=True)
        ready.set()
    thread = threading.Thread(target=drain,daemon=True)
    thread.start()
    try:
        assert ready.wait(180) and p.poll() is None
        yield
    finally:
        if p.poll() is None: os.killpg(p.pid,signal.SIGTERM)
        p.wait(timeout=15)
        thread.join(timeout=5)

def request(path,data=None,headers=None,status=200):
    global cookie
    if isinstance(data,dict): data=json.dumps(data).encode()
    req = urllib.request.Request(origin+path,data,{'Origin':origin,'Cookie':cookie,'Content-Type':'application/json',**(headers or {})})
    try: r=urllib.request.urlopen(req,timeout=90)
    except urllib.error.HTTPError as err: r=err
    body=r.read()
    assert r.status==status,(path,r.status,body[:100])
    if 'Set-Cookie' in r.headers: cookie=r.headers['Set-Cookie'].split(';')[0]
    return json.loads(body) if r.headers.get_content_type()=='application/json' else body

with tempfile.TemporaryDirectory() as state:
    with server(state):
        assert b'/tree.js' in request('/')
        assert request('/branding/favicon.png').startswith(b'\x89PNG')
        assert b'/tree.js' in request('/oauth/google/callback?code=test')
        for path in ['/d1/open','/d1/read/users/0','/server.test.ts','/attachments/'+'a'*64]: request(path,status=404)
        assert request('/health')==b'Branchfolk ready'
        assert request('/api/me',status=401)==b'setup'
        request('/api/register',{}, {'Origin':'https://untrusted.invalid'},403)
        owner=request('/api/register',{'username':'owner','password':'isolated-test-password','code':'local-development-only-setup'})
        assert owner['admin']
        tree=request('/api/example',{})
        path='/api/trees/'+tree['id']
        payload=os.urandom(300000)
        result=request(path+'/media',payload,{'X-Person':tree['tree']['people'][0]['id'],'X-Filename':'photo.jpg','X-Revision':'0'})
        media=path+'/media/'+result['tree']['objects'][-1]['files'][0]['attachment']
        assert request(media)==payload
        child={'key':'12345678-1234-4123-8123-123456789012','anchor':tree['tree']['people'][0]['id'],'relation':'child',
               'details':{'name':'New child','birth':'','birthplace':'','death':'','deathplace':'','deceased':False}}
        added=request(path+'/people',{'revision':1,'addition':child})
        assert added['tree']['people'][-1]['parents']==[0]
        data=io.BytesIO()
        with zipfile.ZipFile(data,'w') as z:
            for f in ['media/clara.jpg','media/james.jpg','media/piano.wav','media/reunion.txt','example.ged']:
                z.write('../../apps/web/'+f,f)
        bundled=request('/api/trees',data.getvalue(),{'X-Filename':'archive.gedzip'})
        archive='/api/trees/'+bundled['id']+'/media/'+bundled['tree']['objects'][0]['files'][0]['attachment']
        # A large plain original exceeds D1 row limits and is held in R2.
        large=b'0 HEAD\n1 GEDC\n2 VERS 7.0\n0 @I@ INDI\n1 NAME Large\n'+(b'1 _EXTRA '+b'x'*950+b'\n')*4750+b'0 TRLR\n'
        big=request('/api/trees',large,{'X-Filename':'large.ged'})
        invite=request(path+'/members',{'username':'friend','policy':{'role':'viewer','read':{'everyone':True},'media':False}},status=201)
        before=request(archive)
        assert before
    with server(state):
        assert request('/api/me')['id']==owner['id']
        assert request('/api/trees/'+big['id'])['tree']['people'][0]['name']=='Large'
        assert request(path)['revision']==2
        assert request(media)==payload and request(archive)==before
        proof='d'*64
        request('/api/approve',{'challenge':hashlib.sha256(proof.encode()).hexdigest(),'sync':True},status=204)
        token=request('/api/exchange',proof.encode()).decode()
        device={'Authorization':'Bearer '+token,'Cookie':''}
        replica=request('/api/sync/tree',{'account':owner['id'],'id':tree['id'],'media':True},device)
        assert replica['tree']['people'][-1]['name']=='New child'
        assert len(replica['tree']['people'])-1 in replica['tree']['people'][0]['children']
        assert base64.b64decode(replica['tree']['objects'][-1]['files'][0]['content'])==payload
        request('/api/logout',{},status=204)
        request(media,status=401)
        friend=request('/api/register',{'username':'friend','password':'guest-password-for-test','code':invite['code']})
        assert not friend['admin']
        request(media,status=403)
    with server(state):
        assert request('/api/me')['id']==friend['id']
        assert request(path)['tree']['objects']==[]
        request(media,status=403)
        request('/api/logout',{},status=204)
        assert request('/api/login',{'username':'owner','password':'isolated-test-password'})['id']==owner['id']
    print('Worker, Blood, authorization, D1 recovery, private R2 and GEDZIP passed')
