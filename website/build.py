"""Publish only static files. Copy, anchors, installation commands and credits
come from the repository's two Markdown entry points at build time."""
from pathlib import Path
from urllib.parse import urljoin, urlsplit, unquote
from html import escape
from hashlib import sha256
from bs4 import BeautifulSoup, Comment
from cmarkgfm import github_flavored_markdown_to_html, Options
from collections import Counter
import re, json, shutil, argparse

BASE = Path(__file__).resolve().parent
DEFAULT = 'look-back-lysj/dsh-our-free-model'
HOME = 'README.md'
GUIDE = 'docs/ofm-guide.md'
PAGES = {HOME: 'index.html', GUIDE: 'companion.html'}
KNOWN = {
    '赞助商': 'north', '桌面安装包': 'freight', '独立本地服务': 'signal',
    '装进 dsh': 'works', '核心能力': 'reef', '网络与隐私': 'locks',
    '开发与贡献': 'studio', '许可证': 'archive', '贡献者': 'lanterns', 'Star 趋势': 'orbit',
    '界面': 'windows', '模型与用量': 'isles', '其他安装方式': 'market',
    '已知边界': 'warning', '本地数据与反馈': 'beach', '提交前自查': 'studio'
}
ALLOWED = set('h1 h2 h3 h4 h5 h6 p hr br a ol ul li strong em b i small sub sup s del kbd span div pre code blockquote img table thead tbody tr th td details summary'.split())

def markup(md):
    return BeautifulSoup(github_flavored_markdown_to_html(md,options=Options.CMARK_OPT_UNSAFE),'html5lib').body

def slug(text):
    return re.sub(r'[^\w -]','',text.strip().lower()).replace(' ','-')

def clean(doc, key, repo, out):
    """Markdown can contain HTML. Only expose standard reading elements and inert images."""
    for el in doc.select('script,iframe,object,embed,svg,video,style,form,template,link,meta,audio'):
        el.decompose()
    for c in doc.find_all(string=lambda n:isinstance(n,Comment)):c.extract()
    for z in doc.select('picture'):
        if z.img:z.replace_with(z.img.extract())
        else:z.decompose()
    # Interactive panoramas already have a real canvas counterpart. Never turn the same
    # horizontal frame strip into 24 repeated links on the site.
    for row in doc.select('pre'):
        if row.find('span',id=re.compile('^user-content-cabin-')):row.decompose()
    for cue in doc.select('a[name="ofm-cabin"]'):
        cue.parent.decompose()
    for im in doc.select('img'):
        src=im.get('src','')
        if (im.get('width')=='100%' and 'images/' in src and ('rails/' in src or 'express/' in src)):
            node=im.find_parent('a') or im
            par=node.parent
            node.decompose()
            if par.name=='p' and not par.get_text(strip=True):par.decompose()
    for el in doc.find_all(True):
        if el.name not in ALLOWED:
            el.unwrap()
            continue
        old=dict(el.attrs)
        el.attrs={}
        if old.get('title'):el['title']=old['title']
        if el.name=='a':
            if old.get('name'):
                el['id']=old['name']
            u=old.get('href','')
            if not u:continue
            parsed=urlsplit(u)
            if parsed.scheme:
                if parsed.scheme not in ('https','mailto'):el.unwrap();continue
            elif parsed.netloc or '\\' in u:el.unwrap();continue
            elif parsed.path:
                dest=urlsplit(urljoin('https://source.invalid/'+key,u)).path.lstrip('/')
                suffix=('#'+parsed.fragment if parsed.fragment else '')
                if dest in PAGES:u=PAGES[dest]+suffix
                elif dest=='docs/images/qq-group-1128964440.png':
                    u=dest
                    el['class']='qr'
                else:u='https://github.com/'+repo+'/blob/main/'+dest+suffix
            if u.startswith('https:'):
                el['target']='_blank'
                el['rel']='noopener noreferrer'
            el['href']=u
        elif el.name=='img':
            u=old.get('src','')
            v=urlsplit(u)
            if v.scheme=='https' and v.hostname in {'avatars.githubusercontent.com','img.shields.io','api.star-history.com','raw.githubusercontent.com'}:
                el['referrerpolicy']='no-referrer'
            elif not v.scheme and not v.netloc and '\\' not in u:
                u=urlsplit(urljoin('https://source.invalid/'+key,u)).path.lstrip('/')
                if not (u.startswith('docs/images/') or u=='icon.svg') or not (out/u).is_file():
                    el.decompose();continue
            else:el.decompose();continue
            el['src']=u;el['alt']=old.get('alt','')
            el['loading']='lazy';el['decoding']='async'
            if old.get('width','').isdigit():el['width']=old['width']
            if old.get('height','').isdigit():el['height']=old['height']
        elif el.name in ('td','th'):
            for k in ['colspan','rowspan']:
                if old.get(k,'').isdigit():el[k]=old[k]
        elif el.name in ('h2','h3','h4'):el['id']=slug(el.get_text(strip=True))
    for p in list(doc.select('p')):
        if not p.get_text(strip=True) and not p.select('img,a,code'):p.decompose()

def pages(md, key, repo, out, version):
    guide=key==GUIDE
    doc=markup(md)
    opening=doc.find('div')
    title=opening.find('h1').get_text(' ',strip=True)
    summary='' if guide else opening.h1.find_next_sibling('p').get_text(' ',strip=True)
    # The masthead's heading + sentence become the hero. Keep the group link and awards below.
    flags=[]
    if not guide:
        for p in opening.find_all('p',recursive=False):
            if '1128964440' in p.get_text() or p.select_one('img[src*="qq-group-"]') or (p.a and 'qq-group-' in p.a.get('href','')):
                flags.append('<div class="community">'+str(p)+'</div>')
            elif p.select_one('img[src*="trendshift-"]'):
                flags.append('<div class="laurels">'+str(p)+'</div>')
    opening.extract()
    clean(doc,key,repo,out)
    auxiliary=markup('\n'.join(flags)) if flags else None
    if auxiliary:
        clean(auxiliary,key,repo,out)
        for el in auxiliary.select('div'):
            link=el.select_one('.qr')
            el['class']='community' if link else 'laurels'
    sections=[];links=[];ids={}
    for h in list(doc.find_all(recursive=False)):
        if h.name=='h2':
            label=h.get_text(strip=True).replace('🙏','').strip()
            if label=='赞助商':
                h.clear()
                h.append(label)
            icon=h.img.extract() if h.img else None
            ident=h.attrs.pop('id')
            if ident in ids:raise ValueError('Repeated heading '+ident)
            ids[ident]=label
            number=len(sections)+1
            name=KNOWN.get(label,'library')
            if not icon:icon='<img alt="" src="art/'+('star' if name=='north' else 'ticket')+'.png">'
            h.clear();h.append(label)
            htxt='<h2>'+str(icon)+h.decode_contents()+'</h2>'
            st=f'<section id="{escape(ident,quote=True)}" data-label="{escape(label,quote=True)}" data-scene="{name}" tabindex="-1">'
            sections.append([st,htxt])
            links.append(f'<a href="#{escape(ident,quote=True)}" class="stop" data-world="{name}"><span>{number:02}</span>{escape(label)}</a>')
        elif sections:
            if h.name=='table':
                if not guide and len(sections)==1:h['class']='sponsor'
                elif guide:h['class']='guidegrid'
            if h.select_one('img[src^="https://avatars."]'):h['class']='wall'
            if h.name=='p':
                for token,scene in [('box','market'),('case','archive'),('warn','warning')]:
                    if h.select_one('[src$="/p-'+token+'.svg"]'):h['data-sub']=scene
            sections[-1].append(str(h))
        elif h.get_text(strip=True):
            raise ValueError('Unassigned content before first heading')
    if not sections:raise ValueError('No chapters')
    if not guide:
        if not all(v in ids for v in ['桌面安装包','独立本地服务','装进-dsh','核心能力','网络与隐私']):
            raise ValueError('Installation chapter anchors were changed. Update the navigation before deploying.')
        if list(ids.values())[0]!='赞助商':raise ValueError('Keep sponsor information as the first station.')
    body='\n'.join(''.join(sec)+'</section>' for sec in sections)
    if guide:
        intro='<div class="guide-title"><a href="index.html#核心能力">← 返回手册</a><h1>'+escape(title)+'</h1><p>选择条目，或直接搜索安装方式、设置和常见问题。</p><button data-open="search" class="chip">搜索手册</button></div>'
        before=''
    else:
        intro=(BASE/'cover.html').read_text('utf8').replace('%%TITLE%%',escape(title)).replace('%%LEAD%%',escape(summary).replace('或自己的 API Key','<br>或自己的 API Key',1))
        before='' if not auxiliary else '<div class="exchange">'+auxiliary.decode_contents()+'</div>'
    template=(BASE/'layout.html').read_text('utf8')
    for k,v in {
        'TITLE':escape(title), 'MODE':'guide' if guide else 'main',
        'HERO':'' if guide else '<link rel="preload" href="art/ofm.png" as="image">',
        'BLURB':escape(summary or 'OFM 使用手册与设置速查'), 'INTRO':intro,'TRACK':''.join(links),
        'BODY':body,'BEFORE':before,'HOME':'index.html' if guide else '#home',
        'GITHUB':'https://github.com/'+repo, 'VERSION':escape(version),
        'DOC':'companion.html' if not guide else '#界面'
    }.items():template=template.replace('%%'+k+'%%',v)
    if re.search(r'%%[A-Z]+%%',template):raise ValueError('Unresolved layout field')
    (out/PAGES[key]).write_text(template,'utf8')
    index=[]
    for block in BeautifulSoup(body,'html5lib').select('section'):
        index.append([block['data-label'],PAGES[key]+'#'+block['id'],' '.join(block.stripped_strings)])
    return index

def produce(repo_dir,public,repo):
    if not re.fullmatch(r'[\w.-]+/[\w.-]+',repo):raise ValueError('Invalid repository')
    out=public.resolve()
    if out.exists() and any(out.iterdir()):raise ValueError('Use a new or empty output directory')
    out.mkdir(exist_ok=True,parents=True)
    for f in (BASE/'static').rglob('*'):
        if f.is_file():
            if f.is_symlink() or f.suffix not in ('.js','.css','.webp','.png','.woff2'):raise ValueError(f)
            dest=out/f.relative_to(BASE/'static')
            dest.parent.mkdir(parents=True,exist_ok=True)
            shutil.copyfile(f,dest)
    # Explicit allowlist. No source files from the gateway or local development folders.
    docs=repo_dir/'docs/images'
    for file in [repo_dir/'icon.svg',*docs.glob('sponsor-beichen-logo.png'),*docs.glob('qq-group-1128964440.png'),*docs.glob('trendshift-*.svg'),*(docs/'rails').glob('p-*.svg'),*(docs/'rails').glob('stamp-*.svg')]:
        if file.is_symlink() or not file.resolve().is_relative_to(repo_dir.resolve()):raise ValueError(file)
        dest=out/file.relative_to(repo_dir)
        dest.parent.mkdir(exist_ok=True,parents=True)
        shutil.copyfile(file,dest)
    data={'worlds':{}}
    for scene in sorted((BASE/'scenes').glob('*.json')):
        key=scene.stem
        payload=json.loads(scene.read_text('utf8'))
        if key in ['track','sprites']:data[key]=payload
        else:data['worlds'][key]=payload
    if len(data['worlds'])<22:raise ValueError('Missing ride scenes')
    js=lambda o:json.dumps(o,separators=(',',':'),ensure_ascii=False).replace('<','\\u003c')
    (out/'worlds.js').write_text('const RAIL_DB='+js(data)+';\n','utf8')
    festival=repo_dir/'docs/images/express/festival.svg'
    if festival.is_symlink() or not festival.resolve().is_relative_to(repo_dir.resolve()):raise ValueError(festival)
    shutil.copyfile(festival,out/'art/festival.svg')
    v=json.loads((repo_dir/'package.json').read_text('utf8'))['version']
    searches=[];source_cmds=[];shown_cmds=[];release=None
    for name in [HOME,GUIDE]:
        md=(repo_dir/name).read_text('utf8')
        searches.extend(pages(md,name,repo,out,v))
        source_cmds.extend(x.get_text() for x in markup(md).select('pre>code'))
        page=BeautifulSoup((out/PAGES[name]).read_text('utf8'),'html5lib')
        shown_cmds.extend(x.get_text() for x in page.select('article pre>code'))
        if name==HOME:
            primary=page.select_one('article a[href$="/releases/latest"]')
            if primary and primary['href'].startswith('https://github.com/'):release=primary['href']
            sponsor=lambda d:[a['href'] for a in d.select('a[href*="beichenapi.com/"]')]
            if not sponsor(page) or sponsor(page)!=sponsor(markup(md)):raise ValueError('Sponsor links changed')
    if Counter(shown_cmds)!=Counter(source_cmds):raise ValueError('Commands changed')
    (out/'index-data.js').write_text('const INDEX='+js(searches)+';\nconst RELEASE='+js(release)+';\n','utf8')
    (out/'.nojekyll').write_text('','utf8')
    # Links opened from the hall are not present until its dialog is rendered.
    for asset in ('hall.webp','islands.webp','festival.svg'):
        if not (out/'art'/asset).is_file():
            raise ValueError('Missing station artwork: '+asset)
    # All routes and local assets must work from a GitHub project subdirectory.
    loaded={n:BeautifulSoup((out/n).read_text('utf8'),'html5lib') for n in PAGES.values()}
    for n,tree in loaded.items():
        ids=[z['id'] for z in tree.select('[id]')]
        if len(ids)!=len(set(ids)):raise ValueError('Duplicate IDs in '+n)
        for e in tree.select('[src],[href]'):
            u=e.get('src',e.get('href'))
            if u.startswith(('https://','mailto:')):continue
            path,_,fragment=unquote(u).partition('#')
            if path and (path.startswith('/') or '..' in path or not (out/path).is_file()):raise ValueError((n,u))
            if fragment and (path or n) in loaded and not loaded[path or n].find(id=fragment):raise ValueError((n,u))
    # Keep existing visits from combining old controls with new scripts after a release.
    versions={f.name:sha256(f.read_text('utf8').encode('utf8')).hexdigest()[:12]
              for f in out.iterdir() if f.suffix in {'.css','.js'}}
    for n in PAGES.values():
        html=(out/n).read_text('utf8')
        for asset,token in versions.items():
            attr='src' if asset.endswith('.js') else 'href'
            html=html.replace(f'{attr}="{asset}"',f'{attr}="{asset}?v={token}"')
        (out/n).write_text(html,'utf8')
    print(f'OFM {v} | {len(searches)} chapters | {len(source_cmds)} command blocks | {len(data["worlds"])} scenes')
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--repo-dir',type=Path,default=BASE.parent)
    p.add_argument('--out',type=Path,required=True)
    p.add_argument('--repository',default=DEFAULT)
    args=p.parse_args()
    produce(args.repo_dir.resolve(),args.out,args.repository)
