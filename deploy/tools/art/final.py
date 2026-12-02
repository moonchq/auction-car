import json, subprocess, os
F = {151:'151-0',152:'152-0',153:'153-1',154:'154-0',250:'250-1',251:'251-0',252:'252-0',253:'253-0',350:'350-0',351:'351-0y',352:'352-0',353:'353-1',
 450:'450-0',451:'451-0y',452:'452-1',453:'453-0',509:'509-1',543:'543-4',602:'602-0',648:'648-1y',649:'649-0',650:'650-4',651:'651-0',748:'748-2',749:'749-0y',
 750:'750-1',751:'751-1',842:'842-0',843:'843-0',844:'844-0',845:'845-0',914:'914-0y',915:'915-0y',916:'916-0',917:'917-0'}
EXTRA = {543:'bb37b310b98f48eebdf5b56958fe6f91', 650:'8389fcd1f29345608955b9392b51d23f', 748:'2397b2f4e8384e6e86f9b3feb3e83553'}
p = json.load(open('picks.json'))
allc = {}
for f in ['cands1.json', 'cands2.json', 'cands.json']:
    for v in json.load(open(f)).values():
        for m in v: allc[m['uid']] = m
rar = json.loads(subprocess.check_output(['node', '-e', '''import("/home/user/auction-car/tgcloud/lib/catalog_world.js").then(M=>{const o={};for(const cid of Object.keys(M.WORLD)){const rows=M.buildCountry(cid);M.WORLD[cid].cars.forEach((c,i)=>{o[c[5]]=[rows[i][0],rows[i][2]]})}console.log(JSON.stringify(o))})''']))
os.makedirs('out', exist_ok=True); meta = {}
for id, f in F.items():
    name, r = rar[str(id)]
    uid = EXTRA.get(id) or p[str(id)]['c'][int(f.split('-')[1][0])]['uid']
    m = allc[uid]
    subprocess.run(['../imgenv/bin/python', '-I', '../sf/comp.py', f'r/{f}.png', r, f'out/car-{id}.jpg'], check=True)
    meta[id] = {'car': name, 'author': m['author'], 'license': m['license'], 'page': m['page'], 'model': m['name']}
json.dump(meta, open('meta.json', 'w'), ensure_ascii=False, indent=1)
print(len(meta))
