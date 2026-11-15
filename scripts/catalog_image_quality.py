"""Canonical source asset identities. Product photos never reuse carousel thumbnails."""
from urllib.parse import urlsplit,urlunsplit,parse_qsl,urlencode
TRANSFORMS={'width','height','crop','crop_left','crop_top','crop_width','crop_height','pad_color'}
def shopify(u):return u.hostname=='cdn.shopify.com' and u.path.startswith('/s/files/') or u.path.startswith('/cdn/shop/')
def product_photo_url(raw):
 raw=raw.strip();u=urlsplit(raw)
 if u.hostname=='static.nike.com' and '/a/images/t_default/' in u.path:return raw.replace('/t_default/','/t_PDP_1728_v1/')
 if u.hostname=='us.balmain.com' and '/cdn/shop/' in u.path and '_grande.' in u.path:return raw.replace('_grande.','.')

 if not shopify(u) or any(v in u.query.lower() for v in ('signature','token','x-amz-')):return raw
 q=dict(parse_qsl(u.query));width=q.get('width','0');height=q.get('height','0')
 if 'crop' in q or width.isdigit() and 0<int(width)<1200 or height.isdigit() and 0<int(height)<1200:
  pairs=[(k,v) for k,v in parse_qsl(u.query) if k not in TRANSFORMS]+[('width','1600')]
  return urlunsplit((u.scheme,u.netloc,u.path,urlencode(pairs),u.fragment))
 return raw

def identity(raw):
 u=urlsplit(raw)
 return urlunsplit((u.scheme,u.netloc,u.path,urlencode([(k,v) for k,v in parse_qsl(u.query) if k not in TRANSFORMS]),u.fragment)) if shopify(u) else raw

def gallery(values):
 result={}
 for value in values:
  url=product_photo_url(value)
  result.setdefault(identity(url),url)
 return list(result.values())
