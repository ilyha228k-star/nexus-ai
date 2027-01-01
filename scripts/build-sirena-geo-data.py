#!/usr/bin/env python3
"""Build compact local geography, with version-pinned public-domain sources.
Acquire the three exact GeoJSON files separately; no network or hidden inputs.
"""
import hashlib,json,pathlib,sys
FILES={
'ne_50m_land.geojson':'e874b27a51d146452be360cafb3cc50c86001074a67d534113e6534682f9826b',
'ne_110m_land.geojson':'9e0729ee253ca7d7a5c4ae9395fb1902264c5377c52e224d13dd85010e2835d9',
'ne_110m_admin_0_countries.geojson':'6866c877d39cba9c357620878839b336d569f8c662d3cfab4cb1dbe2d39c977f',
'ne_110m_populated_places.geojson':'a86028b083182b68c7620fc6e1a8a47ee547cb9cd2fb62ccbb78bea786440899',
}
def load(folder,n):
 raw=(folder/n).read_bytes()
 if hashlib.sha256(raw).hexdigest()!=FILES[n]:raise ValueError(f'Unexpected upstream bytes: {n}')
 return json.loads(raw)['features']
def polys(geom):
 data=geom['coordinates'];return [data] if geom['type']=='Polygon' else data if geom['type']=='MultiPolygon' else []
def compact(poly):
 return [[[round(float(x),4),round(float(y),4)] for x,y in ring] for ring in poly]
def main():
 folder=pathlib.Path(sys.argv[1]);output=pathlib.Path(sys.argv[2])
 land=[compact(poly) for f in load(folder,'ne_110m_land.geojson') for poly in polys(f['geometry'])]
 countries={}
 for f in load(folder,'ne_110m_admin_0_countries.geojson'):
  p=f['properties'];id=p['ADM0_A3']
  if id in countries:raise ValueError('Duplicate admin0 ID '+id)
  countries[id]={'name':p['NAME'],'ru':p.get('NAME_RU') or p['NAME'],'polygons':[compact(p) for p in polys(f['geometry'])]}
 cities={}
 for f in load(folder,'ne_110m_populated_places.geojson'):
  p=f['properties'];key=p.get('WIKIDATAID');xy=f['geometry']['coordinates']
  if not key or not key.startswith('Q') or not key[1:].isdigit():continue
  if key in cities:raise ValueError('Duplicate city ID '+key)
  cities[key]={'name':p['NAME'],'ru':p.get('NAME_RU') or p['NAME'],'country':p['ADM0_A3'],'lon':round(xy[0],4),'lat':round(xy[1],4)}
 result={'source':'Natural Earth 1:110m, release v5.1.2','boundaryPolicy':'de facto, generalized, not current/legal borders','land':land,'countries':countries,'cities':cities}
 output.write_text(json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n')
 print('Land polygons',len(land),'countries',len(countries),'cities',len(cities),'bytes',output.stat().st_size)
 if len(sys.argv)>3:
  detail=[compact(poly) for f in load(folder,'ne_50m_land.geojson') for poly in polys(f['geometry'])]
  detailOut=pathlib.Path(sys.argv[3])
  detailOut.write_text(json.dumps({'source':'Natural Earth 1:50m land, release v5.1.2','land':detail},separators=(',',':'))+'\n')
  print('Detailed land polygons',len(detail),'bytes',detailOut.stat().st_size)
if __name__=='__main__':main()
