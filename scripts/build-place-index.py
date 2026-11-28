"""Build the local city picker from the same CC BY 4.0 GeoNames cities1000 source as towns."""
import gzip
import io
import sys
import zipfile
from pathlib import Path

states = dict(pair.split(':',1) for pair in 'AL:Alabama|AK:Alaska|AZ:Arizona|AR:Arkansas|CA:California|CO:Colorado|CT:Connecticut|DE:Delaware|DC:District of Columbia|FL:Florida|GA:Georgia|HI:Hawaii|ID:Idaho|IL:Illinois|IN:Indiana|IA:Iowa|KS:Kansas|KY:Kentucky|LA:Louisiana|ME:Maine|MD:Maryland|MA:Massachusetts|MI:Michigan|MN:Minnesota|MS:Mississippi|MO:Missouri|MT:Montana|NE:Nebraska|NV:Nevada|NH:New Hampshire|NJ:New Jersey|NM:New Mexico|NY:New York|NC:North Carolina|ND:North Dakota|OH:Ohio|OK:Oklahoma|OR:Oregon|PA:Pennsylvania|RI:Rhode Island|SC:South Carolina|SD:South Dakota|TN:Tennessee|TX:Texas|UT:Utah|VT:Vermont|VA:Virginia|WA:Washington|WV:West Virginia|WI:Wisconsin|WY:Wyoming'.split('|'))
with zipfile.ZipFile(sys.argv[1]) as source:
    places = []
    for line in io.TextIOWrapper(source.open('cities1000.txt'), encoding='utf-8'):
        r = line.rstrip('\n').split('\t')
        pop = int(r[14] or 0)
        if r[8] == 'US' or pop >= 15000 or r[7] == 'PPLC':
            region = states.get(r[10], r[8]) if r[8] == 'US' else r[8]
            places.append((pop, f'{r[1]}\t{region}\t{float(r[4]):.4f}\t{float(r[5]):.4f}'))
    places.sort(reverse=True)
    Path('public/places-v1.tsv.gz').write_bytes(gzip.compress(('\n'.join(row for _,row in places)).encode(),mtime=0))
