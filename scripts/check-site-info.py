"""Run after build to verify footer links, metadata and preserved prayer bodies."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit,unquote
import xml.etree.ElementTree as ET
import re,posixpath,tempfile,shutil,subprocess
root=Path(__file__).resolve().parent.parent;out=root/'dist'
class Text(HTMLParser):
 def __init__(self):super().__init__();self.parts=[]
 def handle_data(self,data):self.parts.append(data)
def normalized(value):
 parser=Text();parser.feed(value);return re.sub(r'\s+','',''.join(parser.parts))
class Page(HTMLParser):
 def __init__(self):super().__init__();self.ids=set();self.links=[];self.footers=0;self.h1=0;self.tracker=0
 def handle_starttag(self,t,a):
  a=dict(a)
  if 'id'in a:self.ids.add(a['id'])
  if t=='a' and 'href'in a:self.links.append(a['href'])
  if t=='footer':self.footers+=1
  if t=='h1':self.h1+=1
  if t=='script' and a.get('data-website-id'):self.tracker+=1
pages={}
for p in out.rglob('*'):
 if p.suffix not in ['.html','.htm']:continue
 raw=p.read_text()
 parser=Page();parser.feed(raw);pages[p]=parser
 assert parser.footers==1,(p,parser.footers)
 assert parser.tracker==1,(p,parser.tracker)
 assert raw.count('www.clarity.ms/tag/')==1,(p,raw.count('www.clarity.ms/tag/'))
checked=0
for p,parser in pages.items():
 for href in parser.links:
  u=urlsplit(href)
  if u.scheme or u.netloc:continue
  dest=out/unquote(u.path).lstrip('/') if u.path.startswith('/') else p.parent/unquote(u.path) if u.path else p
  dest=Path(posixpath.normpath(str(dest)))
  if dest.is_dir():dest=dest/'index.html'
  assert dest.exists(),(p,href)
  if u.fragment and dest in pages:assert unquote(u.fragment) in pages[dest].ids,(p,href)
  checked+=1
for slug in ['about','contact','privacy','terms-conditions','disclaimer','sitemap']:
 p=out/slug/'index.html';s=p.read_text();assert pages[p].h1==1
 assert f'content="https://liturgiadelashoras.one/{slug}/"' in s
 assert f'href="https://liturgiadelashoras.one/{slug}/"' in s
 assert '<meta name="description"' in s
 assert 'noindex' not in s
 assert re.search(f'<a href="/{slug}/" aria-current="page"',s)
xml=ET.parse(out/'sitemap.xml');urls=[n.text for n in xml.findall('.//{*}loc')];assert len(urls)==len(set(urls))
assert not list(out.glob('*Performance-on-Search-*'))
for url in urls:
 path=urlsplit(url).path
 target=out/path.lstrip('/')
 if target.is_dir():target=target/'index.html'
 assert target in pages and pages[target].h1==1,url
 assert f'<link rel="canonical" href="{url}">' in target.read_text(),url

with tempfile.TemporaryDirectory() as temp:
 b=Path(temp);shutil.copytree(root/'sync',b/'sync');shutil.copy(root/'index.htm',b/'index.htm')
 subprocess.run(['node',str(root/'scripts/build-calendar.mjs'),temp],check=True)
 n=0
 for p in (b/'sync').rglob('*.htm'):
  before=p.read_text();after=(out/p.relative_to(b)).read_text()
  if 'prayer-heading' not in before:continue
  body=re.split(r'<body\b[^>]*>',before,flags=re.I)[1];body=re.split(r'</body\s*>|</html\s*>',body,flags=re.I)[0].strip()
  original=re.split(r'</h1>',body,flags=re.I)[1]
  if p.name!='index.htm':
   rendered=re.search(r'<article id="cuerpo"[^>]*>([\s\S]*?)</article>',after)[1]
  else:
   rendered=' '.join(content for _,content in re.findall(r'<(section|strong|div)[^>]*data-original[^>]*>([\s\S]*?)</\1>',after))
  assert normalized(original)==normalized(rendered),p
  assert normalized(re.search(r'<h1[^>]*>([\s\S]*?)</h1>',before)[1])==normalized(re.search(r'<h1[^>]*>([\s\S]*?)</h1>',after)[1]),p
  for tag in re.findall(r'<title>[\s\S]*?</title>|<meta\b[^>]*(?:description|og:|twitter:)[^>]*>|<link\b[^>]*canonical[^>]*>',before,re.I):
   assert tag in after,(p,tag)
  n+=1
print(f'PASS: {len(pages)} pages each have one footer, Umami tracker and Clarity tag; {checked} local links/anchors; 6 information pages with unique metadata; {len(urls)} sitemap URLs; {n} prayer/date bodies preserved (all verified as ordered text, with original H1 and SEO tags).')
