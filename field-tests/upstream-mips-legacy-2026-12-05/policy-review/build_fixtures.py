"""Independent inert ELF declarations for the compression interpretation regressions."""
from pathlib import Path
import hashlib,json,struct
OUT=Path(__file__).resolve().parent
rows=[]
def carrier(family,order,shape,compressed):
 endian='<' if order=='little' else '>'
 flags=0x70001001 if family=='mips' else 4
 machine=8 if family=='mips' else 243
 payload=bytes.fromhex('000020020101000100000000000000000000000000000000') if family=='mips' else b'A'+struct.pack(endian+'I',15)+b'riscv\0'+b'\1'+struct.pack(endian+'I',5)
 if family=='mips' and order=='big':payload=struct.pack('>H6B4I',0,32,2,1,1,0,1,0,0,0,0)
 has_program=shape in ['alias','program-only'];has_section=shape in ['section-only','alias']
 phoff=52 if has_program else 0;shoff=(96 if has_program else 64) if has_section else 0
 offset=shoff+80 if has_section else 84
 data=bytearray(offset+len(payload));data[:7]=b'\x7fELF\1'+(b'\1' if order=='little' else b'\2')+b'\1'
 def u16(p,v):struct.pack_into(endian+'H',data,p,v)
 def u32(p,v):struct.pack_into(endian+'I',data,p,v)
 u16(16,2);u16(18,machine);u32(20,1);u32(28,phoff);u32(32,shoff);u32(36,flags);u16(40,52);u16(42,32 if has_program else 0);u16(44,1 if has_program else 0);u16(46,40 if has_section else 0);u16(48,2 if has_section else 0)
 if has_program:
  u32(phoff,0x70000003);u32(phoff+4,offset);u32(phoff+16,len(payload));u32(phoff+20,len(payload));u32(phoff+24,0x800 if shape=='program-only' else 4);u32(phoff+28,4)
 if has_section:
  base=shoff+40;u32(base+4,0x7000002a if family=='mips' else 0x70000003);u32(base+8,0x800 if compressed else 0);u32(base+16,offset);u32(base+20,len(payload));u32(base+32,1)
 data[offset:offset+len(payload)]=payload
 ident=f'{family}-{order}-{shape}'+('-shf-compressed' if compressed else '-ordinary')
 return {'id':ident,'family':family,'byte_order':order,'shape':shape,'sht_compressed':compressed,'ph_flags_0x800_control':shape=='program-only','metadata':{'elfClass':32,'byteOrder':order,'type':2,'flags':flags},'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'hex':data.hex(),'declarations':{'program_table_offset':phoff,'program_entries':1 if has_program else 0,'program_entry_bytes':32 if has_program else 0,'section_table_offset':shoff,'section_entries':2 if has_section else 0,'section_entry_bytes':40 if has_section else 0,'attribute_section_index':1 if has_section else None,'section_flags_offset':shoff+48 if has_section else None,'section_flags':0x800 if compressed else 0,'program_flags':0x800 if shape=='program-only' else (4 if has_program else None),'source_offset':offset,'source_bytes':len(payload),'source_hex':payload.hex(),'source_sha256':hashlib.sha256(payload).hexdigest()},'expected_before':{'parser_ok':True,'provider_admitted':family=='mips' or order=='little','encoded_payload_incorrectly_decoded':compressed},'expected_after':{'ordinary_payload_decoding_preserved':not compressed,'compressed_sht_not_qualified':compressed}}
for family in ['mips','riscv']:
 for order in ['little','big']:
  for shape in ['section-only','alias']:
   for compressed in [False,True]:rows.append(carrier(family,order,shape,compressed))
  rows.append(carrier(family,order,'program-only',False))
receipt={'version':1,'scope':'Declaration-reader compression regressions; invalid encoded declarations contain raw ordinary payloads to expose misinterpretation. No code bytes or target execution. PT p_flags0x800 is a separate ordinary-source control.','producer_uses_rea':False,'target_executed':False,'fixtures':rows}
p=OUT/'fixtures.json';assert not p.exists(),'Keep the original byte receipt immutable';p.write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps({'fixtures':len(rows),'bytes':sum(r['bytes'] for r in rows),'receipt_sha256':hashlib.sha256(p.read_bytes()).hexdigest()}))
