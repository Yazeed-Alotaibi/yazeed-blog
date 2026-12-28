/* Four made-up projects for the demo button. Every place, company and figure
   is invented. No DOM, no network, no clock and no random numbers.

   Each project is authored as a network in short text lines. Dates, float and
   status are never typed in: calculate() works them out. What "really
   happened" is a second run of the same network with as-built durations, so an
   actual date never changes from one update to the next. The planted problems
   are the `edit` and `typed` lines of each revision, and nowhere else.

   # Group/Subgroup|calendar|words      a WBS group; * in a name stands for the words
   code name|duration|predecessors|options     S or F as duration is a milestone
   predecessors: 1010, 1010SS5, 1010-3 (finish-to-start, lag -3); none means the row above
   options: r0 no resources, fnlt:2026-01-31 a date constraint, k6 calendar

   edit lines, kept in every later revision:
   -1010                  delete it and its links
   +1010>1015 name|...    add 1015 after 1010, in the same group
   1010,1020 d=12;p=1000;n=New name;c=so:2026-01-31;k=6 */
'use strict';

const { makeCalendar, makeActivity, makeSchedule, parseIsoDay, isoDay, isWorking } = require('./model.js');
const { calculate } = require('./cpm.js');

const lines = text => text.split('\n').map(line => line.trim()).filter(Boolean);

/* ── the four projects ───────────────────────────────────────────── */

const WATER = `
# Contract milestones|6
1000 Commencement date|S
1010 Site possession given|S|4000
1020 Civil design released for construction|F|2100
1030 Filter building ready for equipment|F|5080,5090
1040 All process equipment delivered to site|F|3030,3130,3230,3330,3430,3530,3650,3730
1050 Permanent power energised|F|7060
1060 First treated water into the network|F|8060,8070,8080
1090 Practical completion|F|9050|fnlt:2026-08-13
# Engineering/Surveys and process|5|and instrument diagrams
2000 Mobilise design team|10|1000
2010 Topographic and buried services survey|15|1000
2020 Ground investigation, boreholes and laboratory tests|25|2010SS5
2030 Process design basis and mass balance|20|2000
2040 Hydraulic profile and plant layout|15
2050 Piping *|25
2060 Client review of piping *|10
# Engineering/Civil and structural|5|Structural design
2070 *, filter building|25|2010,2020,2040
2080 *, clear water tank 2|20|2020,2040
2090 *, chemical building and substation|22|2020,2040
2100 Client approval of civil and structural drawings|10|2070,2080,2090
2130 Yard piping layout and thrust block design|20|2060
2140 Building services design|25|2070,2110
# Engineering/Electrical and control|5
2110 Electrical load list and single line diagram|15|2060
2120 Control philosophy and instrument list|20|2060,2110
2150 Client approval of electrical and control drawings|10|2110,2120
# Procurement/Filter internals and blowers|5|filter underdrains
3000 Tender and order * and media|20|2040,3100
3010 Approve vendor drawings, *|15
3020 Manufacture * and nozzles|44
3030 Ship and clear customs, * and media|20
3200 Tender and order air scour blowers|20|2060,3000
3210 Approve vendor drawings, air scour blowers|15
3220 Manufacture and factory test air scour blowers|65
3230 Ship and clear customs, air scour blowers|15
# Procurement/High lift pumps|5|high lift pumps
3100 Tender and order *|20|2060
3110 Approve vendor drawings, *|20
3120 Manufacture and factory test *|95
3130 Ship and clear customs, *|20
# Procurement/Chemical dosing and sludge|5|dosing skids and storage tanks
3300 Tender and order *|20|2060,3200
3310 Approve vendor drawings, dosing skids|15
3320 Manufacture *|55
3330 Deliver *|10
3700 Tender and order sludge centrifuge and thickener bridge|20|2060,3300
3710 Approve vendor drawings, sludge equipment|15
3720 Manufacture sludge centrifuge and thickener bridge|70
3730 Ship and clear customs, sludge equipment|15
# Procurement/Electrical and control|5|switchgear and transformers
3400 Tender and order *|20|2110
3410 Approve vendor drawings, *|15
3420 Manufacture and factory test *|78
3430 Ship and clear customs, *|15
3500 Tender and order control panels|20|2150,3200
3510 Approve control panel drawings|12
3520 Build and factory test control panels|44
3530 Deliver control panels|8
# Procurement/Pipe and valves|5|ductile iron pipe
3600 Order * and fittings|15|2130,3000
3610 Deliver *, first batch|38
3620 Deliver *, second batch|20
3640 Order process valves and actuators|20|2060,3000
3650 Manufacture and deliver process valves and actuators|42
# Site preparation|6
4000 Agree access and site boundaries with plant operator|10|1000|k5
4010 Set up site offices, stores and fencing|15|1010
4020 Install temporary power and water|10
4030 Locate and mark existing services|10|1010,2010
4040 Divert existing raw water main|18|4030,4020
4050 Strip topsoil and form haul roads|12|4010
4060 Install dewatering wells and pumps|12|4050,2020
# Civil works/Filter building|6|filter building
5000 Excavate to formation, *|18|1020,4060,4040
5010 Trim formation and place blinding, *|5
5020 Fix reinforcement and pour base slab, *|24
5030 Build filter cell walls, first lift|24
5040 Build filter cell walls, second lift|22
5050 Build pipe gallery slab and columns|20|5030
5060 Water test filter cells|12|5040
5070 Erect roof steel and cladding, *|24|5050,5040
5080 Apply protective lining to filter cells|15|5060
5090 Build internal walls, doors and finishes, *|28|5070
# Civil works/Clear water tank 2|6|clear water tank 2
5100 Excavate to formation, *|20|5000
5110 Place blinding and under-slab drainage, *|8
5120 Pour base slab, bays 1 to 6|28|5110,5030
5130 Build perimeter and baffle walls, *|34|5120,5040
5140 Build columns and roof slab, *|34
5150 Strike formwork and clean out, *|10
5160 Water test *|14
5170 Waterproof roof and backfill, *|16
# Civil works/High lift pump station 2|6|pump station 2
5300 Install sheet piles and excavate, *|24|5100
5310 Pour base slab and sump, *|18
5320 Build wet well and pump hall walls|28
5330 Build pump hall roof slab and crane beams|22
5340 Water test wet well|8
5350 Backfill and extract sheet piles, *|10
5360 Install overhead crane, *|8|5330
5370 Build plinths and finishes, *|18|5350
# Civil works/Chemical building and substation|6|chemical building
5200 Excavate foundations, *|10|5110,5030
5210 Pour foundations and ground slab, *|16
5220 Build frame and roof, *|26|5210,5410
5240 Line chemical storage bunds|12
5230 Build walls, doors and finishes, *|24|5220
5400 Excavate and pour foundations, substation|14|5200
5410 Build substation walls and roof|26
5420 Form cable trenches and floors, substation|14
5430 Install doors, finishes and fire stopping, substation|16
# Civil works/Sludge thickener|6|sludge thickener
5500 Excavate to formation, *|12|5300
5510 Pour base cone, *|18|5500,5330
5520 Build thickener walls|20
5530 Water test *|8
5540 Build centrifuge platform and canopy|20|5520
# Civil works/Yard piping and roads|6|water main
5600 Lay raw * to filter building|28|3610,5050
5610 Lay treated * to pump station 2|30|3620,5600,5350
5620 Build valve chambers|24
5630 Lay backwash and drain lines|22|5610,5170
5640 Pressure test yard piping|10|5620,5630
5650 Backfill trenches and reinstate plant roads|28
5660 Tie in to existing raw * during plant shutdown|4|5640,8010
# Mechanical works/Filters|6|Install filter
6000 * underdrains and nozzles|18|1030,3030
6010 Place and grade filter media|14|6030
6020 * gallery pipework|28|6000,3650
6030 * valves and actuators|16
6040 Install air scour blowers and pipework|14|3230,6030
# Mechanical works/Pump station 2|6
6050 Set and align high lift pumps|16|3130,5360,5370
6060 Install pump station pipework and valves|24|3650,6050SS8
6070 Install surge vessel and compressor|8
# Mechanical works/Chemical dosing and sludge|6
6080 Install dosing skids and storage tanks|18|3330,5240,6030
6090 Install dosing pipework and safety showers|16
6110 Install thickener bridge and scraper|12|3730,5530,6080
6120 Install sludge centrifuge and conveyors|14|5540,6110
6130 Pressure test process pipework|10|6030,6060,6090
# Mechanical works/Building services|6
6140 Install ventilation and air-conditioning, all buildings|26|2140,5230,6000
6150 Install lighting, small power and fire alarm|24|2140,5230,7030
# Electrical and control/Power|6
7000 Install earthing grid|14|5420
7010 Set transformers|6|3430,5430
7020 Install medium and low voltage switchgear|14|3430,5430,7000
7030 Install cable trays and conduits|26|5070,5370
7040 Pull power cables|26|7010,7020,7030
7050 Terminate and test power cables|16
7060 Utility company inspection and connection|15||k5;r0
7130 Motor direction tests|8|1050,6050,6040
# Electrical and control/Control system|6
7070 Install control panels|10|3530,5430
7080 Pull and terminate control and instrument cables|24|7030,7070
7090 Install and calibrate instruments|18|6060,6030
7100 Write and test control software|40|2150,3510|k5
7110 Loop checks, all areas|15|1050,7080,7090
7120 Load control software and test operator screens|12|7100,7070,7080
# Testing and commissioning/Preparation|5|commissioning plan
8000 Prepare * and test sheets|20|7100
8010 Client approval of *|10
# Testing and commissioning/Dry and wet tests|6|test high lift pumps
8020 Flush and clean process pipework|8|6130,5640
8030 Dry test filters and blowers|8|7110,7120,7130,6010,6140,6150
8040 Dry *|6|7110,7120,7130,6070
8050 Dry test dosing and sludge equipment|6|7110,7130,6110,6120
8060 Wet test filters and backwash sequence|14|8010,8020,8030,5660
8070 Wet * and surge protection|10|8020,8040
8080 Disinfect clear water tank 2 and treated water main|8|5170,8020
8090 Test treated water quality with independent laboratory|10|1060|k5
8100 Commission dosing and sludge lines|12|8050,1060
8110 Fourteen-day reliability run|14|8090,8100|k7
# Handover|5
9000 Prepare as-built drawings|25|8040
9010 Prepare operation and maintenance manuals|20|1040,8020
9020 Train plant operators|10|8100,9010
9030 Correct snags|12|6140,8110,8020|k6
9040 Remove site offices and restore laydown area|12|5650,8110|k6
9050 Final inspection and taking-over certificate|5|9000,9020,9030,9040|r0
`;

const ROAD = `
# Contract milestones|6|open to traffic
1000 Commencement date|S
1010 Traffic management plan approved|F|2080
1020 Section 1 *|F|6150
1030 Bridge *|F|5190
1040 Section 2 *|F|7150
1090 Road and bridge taken over|F|9050|fnlt:2026-05-28
# Design and approvals/Road|5|design, section
2000 Mobilise design and site team|10|1000
2010 Topographic survey and ground model|20|1000
2020 Boreholes and pavement test pits|25
2030 Alignment and drainage * 1|25|2010
2040 Alignment and drainage * 2|25
2070 Client approval of road * 1|10|2030
2075 Client approval of road * 2|10|2040
2080 Prepare and agree traffic management plan with road police|20|2000
# Design and approvals/Bridge|5|Client approval of bridge
2050 Bridge general arrangement and foundation design|25|2000,2020
2060 Bridge deck and bearing design|25
2090 * foundation design|10|2050
2100 * deck design|10|2060
# Permits and utilities|5
3000 Agree utility diversions with owners|25|2010
3010 Obtain permit for works in the river|35|2000
3020 Divert buried power cables, km 1 to 3|24|3000|k6
3030 Divert water main, km 5 to 7|28||k6
3040 Divert telecom ducts, both sections|18|3000,1010|k6
3050 Hand over land for slip roads|40|2070|r0
# Procurement|5|guardrail, signs and lighting columns
4000 Tender and order precast bridge beams|15|2060
4010 Cast and cure precast beams, spans 1 to 3|34|2100,4000
4020 Cast and cure precast beams, spans 4 to 6|34|4010SS10
4030 Order bridge bearings and expansion joints|15|2100
4040 Manufacture and deliver bearings and expansion joints|60
4050 Order *|15|2075,4030
4060 Manufacture and deliver *|55
4070 Set up asphalt plant|24|1010,4080,6070|k6
4075 Lay trial strip and approve asphalt mix|12||k6
4080 Test and approve quarry for fill and road base|20|2020
# Section 1, km 0 to 4/Earthworks and drainage|6|section 1
6000 Set out and divert traffic, *|5|1010,2070
6010 Clear site and strip topsoil, *|12
6020 Excavate cutting, km 0 to 2|26|6010,3040
6030 Place and compact embankment, km 2 to 4|28|6010,6020SS8,4080
6040 Build box culvert, km 1.6|28|6010,3020
6050 Lay storm drains, *|28|6020
6060 Trim and compact subgrade, *|16|6030,6040,6050
# Section 1, km 0 to 4/Pavement and finishes|6|section 1
6070 Place crushed rock sub-base, *|18
6080 Place road base, *|16
6090 Lay kerbs and drainage channels, *|20
6100 Lay asphalt binder course, *|10|4075,6090
6110 Lay asphalt wearing course, *|8
6120 Install guardrail and signs, *|16|4060,6110
6130 Install road lighting, *|22|4060,6090
6140 Paint road markings, *|5|6110,6120
6150 Safety audit and correct findings, *|6|6130,6140
# River bridge/Foundations|6|abutment 1 and piers 1 to 2
5000 Build river platform and cofferdams|22|1010,2090,3010
5010 Bore piles, *|26
5020 Bore piles, piers 3 to 5 and abutment 2|30
5030 Load test piles|10|5010
5040 Build pile caps, *|20
5050 Build pile caps, piers 3 to 5 and abutment 2|24|5020,5040
# River bridge/Piers and abutments|6|Build columns, piers
5060 * 1 to 2|18|5040
5070 * 3 to 5|24|5050,5060
5080 Build abutments and wing walls|28|5050
5090 Build pier caps|24|5070
5100 Install bearings|8|4040,5080,5090
# River bridge/Deck|6|Erect precast beams, spans
5110 * 1 to 3|9|4010,5100
5120 * 4 to 6|9|4020,5110
5130 Pour deck slab, spans 1 to 3|24|5110
5140 Pour deck slab, spans 4 to 6|24|5120,5130
5150 Build approach slabs and parapets|24|5140,5085
5085 Backfill abutments and build approach embankments|20|5080
5160 Waterproof and surface bridge deck|12|4075,5150
5170 Install expansion joints|8
5180 Load test bridge|4
5190 Safety audit and correct findings, bridge|6
# Section 2, km 4 to 9/Earthworks and drainage|6|section 2
7000 Set out and divert traffic, *|5|2075,6010
7010 Clear site and strip topsoil, *|14
7020 Excavate cutting, km 7 to 9|30|6050,7010
7030 Place and compact embankment, km 4 to 7|34|6030,7010,3030
7040 Build box culverts, km 5.2 and 6.8|34|6040,7010
7050 Lay storm drains, *|34|6050,7020
7060 Trim and compact subgrade, *|20|6060,7030,7040,7050
# Section 2, km 4 to 9/Pavement and finishes|6|section 2
7070 Place crushed rock sub-base, *|22|6070,7060
7080 Place road base, *|20|6080,7070
7090 Lay kerbs and drainage channels, *|26|6090,7080
7100 Lay asphalt binder course, *|12|6100,7090
7110 Lay asphalt wearing course, *|10|6110,7100
7120 Install guardrail and signs, *|20|6120,7110
7130 Install road lighting, *|28|6130,7090
7140 Paint road markings, *|6|7120
7150 Safety audit and correct findings, *|8|7130,7140
# Slip roads and junction, km 4|6|Build retaining wall
8000 Fence and clear slip road land|10|3050
8010 *, north slip road|32|8000,6040,7040
8020 *, south slip road|32
8030 Place fill and drains, slip roads|24|8020,7030
8040 Place sub-base and road base, slip roads|20|7080,8030
8050 Lay asphalt, slip roads|8|7110,8040
8060 Install traffic signals and controller|18
8070 Commission traffic signals with road police|8|8060,7150
# Handover|5
9000 Prepare as-built drawings|25|7110,5170
9010 Prepare maintenance manual and asset register|20|5190
9020 Remove temporary diversions and restore verges|16|1020,1030,1040,8070|k6
9030 Joint inspection and snag list|8
9040 Correct snags|14||k6
9050 Final inspection and taking-over certificate|5|9000,9010,9040|r0
`;

const MINE = `
# Contract milestones|6
1000 Notice to proceed|S
1010 Camp ready for 400 people|F|4040
1020 First ore to crusher|F|8030
1030 Grid power available|F|7060
1040 First concentrate produced|F|8080
1090 Stage 2 performance accepted|F|9030|fnlt:2027-01-14
# Engineering|5|design, mill and flotation building
2000 Confirm process design and mass balance|25|1000
2010 Ground investigation, plant and tailings areas|30|1000
2020 Plant layout and equipment list|20|2000
2030 Civil design, crusher and conveyor|30|2010,2020
2040 Civil *|30|2010,2020
2050 Structural steel *|35
2060 Piping and pump design|30|2020
2070 Electrical and control design|35|2020
2080 Tailings dam design|30|2010
2090 Independent review of tailings dam design|15
# Procurement/Long-lead equipment|5|transformers and motor control centres
3000 Tender and order primary crusher|20|2020
3010 Manufacture primary crusher|120
3020 Ship and haul primary crusher to site|30
3100 Tender and order grinding mill|20|2020
3110 Manufacture grinding mill and motor|150
3120 Ship and haul grinding mill to site|35
3200 Tender and order flotation cells and pumps|20|2060
3210 Manufacture flotation cells and pumps|85
3220 Deliver flotation cells and pumps|15
3300 Tender and order *|20|2070
3310 Manufacture *|110
3320 Deliver *|15
# Procurement/Materials|5|structural steel, mill building
3400 Order conveyor steel, belt and idlers|20|2030,3500
3410 Fabricate and deliver conveyor modules|44
3500 Order *|15|2050
3510 Fabricate *|44
3520 Deliver *|15|3510SS10,3510FF5
3600 Order tailings pipe and dam liner|15|2090,3400
3610 Deliver tailings pipe and dam liner|42
# Site establishment|6
4000 Upgrade access road|30|1000
4010 Clear and grade camp area|12
4020 Install camp accommodation units|28
4030 Install camp water, sewage and power|24|4010
4040 Fit out and certify camp kitchen and clinic|14|4020,4030
4050 Set up concrete batching plant|16|4010
4060 Bulk earthworks, plant area|36|2010,4000
4070 Bulk earthworks, conveyor corridor|30
# Open pit|6|Remove overburden, benches
5000 Clear and strip topsoil, pit stage 2|20|1010,4060
5010 Build haul road to crusher|34
5020 * 1 and 2|44|5000,5060
5030 * 3 and 4|44
5040 Drill and blast first ore bench|26
5050 Stockpile first ore at crusher|14|5010,5040,6020
5060 Assemble haul trucks and shovel|30|1010,5010
# Crushing station|6
6000 Excavate crusher pit|20|1010,2030,4060
6010 Pour crusher foundations and walls|40|4050,6000
6020 Build retaining wall and truck dump platform|28|6010,6220
6030 Erect crusher building steel|20|6010,6230
6040 Install primary crusher|26|3020,6030
6050 Install apron feeder and dust control|18
6060 Install crusher power and controls|20|6050,7040
# Overland conveyor|6|Erect conveyor modules
6100 Pour conveyor footings|34|2030,4070,6010,6210
6110 *, first 1.5 km|28|3410,6100,6030
6120 *, second 1.5 km|28
6130 Build transfer tower|24|6110
6140 Install belt, drives and pull cords|22|6120,6130
# Mill and flotation building/Concrete and steel|6|Erect building steel
6200 Excavate mill and flotation foundations|18|2040,4060,6000
6210 Pour mill foundation|38|4050,6200
6220 Pour flotation and pump foundations|30|6100
6230 *, mill bay|30|3520,6210
6240 *, flotation bay|26|6220,6230
6250 Install overhead crane|12|6230
6260 Fix roof and wall cladding|24|6240
# Mill and flotation building/Equipment and pipe|6
6300 Set mill bearings and girth gear|18|3120,6250
6310 Install mill shell, liners and motor|34
6320 Install flotation cells|28|3220,6240,6250
6330 Install slurry pumps and cyclones|22
6340 Install process pipework|40|2060,6260,6330
6350 Pressure test process pipework|12
6360 Install reagent tanks and dosing lines|24|6260,6330
6370 Pull and terminate cables, mill building|36|6260,7040,6310SS10
# Tailings storage|6
6400 Strip and prepare dam foundation|24|1010,2090,4070
6410 Place starter dam fill|42|5020,6400
6420 Install dam liner and drains|30|3610,6410
6430 Lay tailings and return water pipelines|34|3610,6420
6440 Install dam monitoring instruments|12|6420
6450 Regulator inspection of tailings dam|10|6430,6440|k5;r0
# Power and water|6|substation
7000 Build main * platform and foundations|28|2070,4060,6010
7010 Set transformers and motor control centres|18|3320,7000
7020 Erect overhead power line, 12 km|44|4070,7000
7030 Drill and equip two water wells|30|4000
7035 Lay raw water pipeline and tank|34|7030,7020
7040 Install * switchgear and cables|26|7010
7050 Test * protection|10|7040,7020
7060 Grid company inspection and energisation|15||k5;r0
# Commissioning|6
8000 Dry run crusher and conveyor|14|1030,6020,6060,6140
8010 Dry run mill and flotation|16|1030,6370,6310
8020 Water run, full process|18|6350,6360,6450,7035,8010
8030 Feed first ore to crusher|6|5050,5060,8000
8040 Train operators and maintenance crews|20|8000|k5
8050 Complete operating and maintenance manuals|25|8000|k5
8060 Load mill grinding balls and first reagents|5|8020
8080 Ore run and first concentrate|14|1020,8040,8060
8090 Ramp up to 80% of design rate|40|1040|k7
# Handover|5
9000 Fourteen-day performance test|14||k7
9010 Correct outstanding defects|15||k6
9020 Prepare as-built drawings|25|8020
9030 Final acceptance inspection|5|8050,9010,9020|r0
`;

const AIRPORT = `
# Contract milestones|6
1000 Commencement date|S
1010 Airside work area handed over|F|3030
1020 Building weathertight|F|5040,5020
1030 Permanent power available|F|6050
1040 Baggage system ready for trials|F|7050
1050 Operational trials passed|F|9060
1090 Terminal extension opened|F|9100|fnlt:2027-01-14
# Design and approvals|5
2000 Mobilise design team|10|1000
2010 Survey existing terminal and buried services|20|1000
2020 Concept design and passenger flow study|25|2000
2030 Structural design, pier and gates|30|2010,2020
2040 Facade and roof design|25|2020
2050 Mechanical, electrical and plumbing design|35|2020
2060 Baggage, security and airport systems design|35|2020
2070 Fire and life safety approval|20|2030,2050
2080 Aviation authority approval of works plan|25|2020|r0
2090 Building permit|15|2070|r0
# Procurement|5|Tender and order
3100 * structural steel|15|2030
3110 Fabricate structural steel|44
3200 * facade and roof panels|20|2040,3100
3210 Manufacture and deliver facade and roof panels|65
3300 * baggage system|25|2060,3600
3310 Manufacture baggage conveyors and sorters|120
3320 Ship and clear customs, baggage system|20
3400 * passenger boarding bridges|20|2030,3600
3410 Manufacture passenger boarding bridges|110
3420 Ship and deliver passenger boarding bridges|25
3500 * air handling units and chillers|20|2050,3400
3510 Manufacture and deliver air handling units and chillers|44
3600 * switchgear and generators|20|2050,3200
3610 Manufacture and deliver switchgear and generators|85
3700 Order security scanners and check-in desks|20|2060,3500
3710 Manufacture and deliver security scanners and check-in desks|44
# Enabling works|6
3000 Install airside security fence and gate|14|2080
3010 Relocate ground vehicle route|16
3020 Divert fuel and drainage lines under apron|28|2010,3000
3030 Break out existing apron slab|18|3010,3020
3040 Protect existing terminal and build dust screens|12|2080,4140
# Structure/Foundations|6|Build pile caps and ground beams, gates
4000 Bore piles, gates 11 to 14|26|1010,2090
4010 Bore piles, gates 15 to 18|26
4020 * 11 to 14|24|4000
4030 * 15 to 18|24|4010,4020
4040 Lay under-slab drains and ducts|20|4020
4050 Pour ground slab|24|4030,4040
# Structure/Frame|6|Fix metal deck and pour level
4100 Erect steel frame, gates 11 to 14|24|3110,4020,4050SS10
4110 Erect steel frame, gates 15 to 18|24|4030,4100
4120 * 1 slab|26|4100,4050
4130 * 2 slab|26|4110,4120
4140 Apply fire protection to steel|24
# Envelope|6|Install curtain wall
5000 Install roof panels and waterproofing|34|3210,4130
5010 *, airside elevation|36|3210,4140
5020 *, landside elevation|28|3040,5010
5030 Install roof lights and smoke vents|14|5000
5040 Water test roof and facade|10|5010,5030
# Building services|6
6000 Install main ductwork and pipework|42|4140,5000
6010 Set chillers and air handling units|14|3510,5000
6020 Build electrical rooms and set switchgear|22|3610,4140
6030 Install cable trays and main cables|38|4140,6020SS6
6040 Install standby generators|14|3610,6020
6050 Test and energise main switchgear|14|6020,6030,6040
6060 Install fire sprinklers|36|6000SS10,4140
6070 Install fire alarm and voice alarm|30|6030
6080 Install lighting and small power|34|1020,6030
6090 Install lifts, escalators and travelators|40|1020,8000
6100 Commission cooling and ventilation|24|1030,6000,6010,8020
# Baggage and airport systems|6|Test baggage system
7000 Install baggage conveyors, basement level|34|3320,4120
7010 Install sorters and make-up carousels|28
7020 Install explosive detection scanners|16|3710,7010
7030 Install baggage controls and cabling|26|7010,6030
7040 * without bags|18|1030,7020,7030
7050 * with trial bags|14
7060 Install network rooms and data cabling|32|6030,8000
7070 Install flight information and public address systems|24|7060,8020
7080 Integrate airport systems with existing terminal|24|7070,1030
# Gates and apron|6|boarding bridges
7100 Build boarding bridge foundations|22|4030,4050
7110 Pour new apron slab|36
7120 Install fuel hydrants and ground power|24
7130 Erect *, gates 11 to 14|20|3420,5010,7120
7140 Erect *, gates 15 to 18|20
7150 Install aircraft docking guidance|14
7160 Paint apron markings and set out stands|10
7170 Commission *|12|1030,7140,7150
# Interiors|6
8000 Build internal walls|38|1020,4130
8010 Install toilets and wet areas|30
8020 Install ceilings|36|6000,6060,6080,8000
8030 Lay stone and vinyl floors|34|8010,8020
8040 Install check-in desks and security lanes|22|3710,8030
8050 Install seats, signs and counters|20|8030
8060 Connect to existing terminal and remove dust screens|14|3040,8030
# Testing and operational trials|6|operational trials
9000 Test fire and life safety systems together|16|6070,6100,6060,6090,8020
9010 Fire authority inspection|8||k5;r0
9020 Train airport staff and airline crews|20|7050,7080,7170|k5
9030 Basic *|12|1040,8040,8050,9010
9040 Full * with volunteers|10|9020,9030,8060
9060 Correct trial findings|10
# Handover|5
9070 Aviation authority inspection and licence|15|1050,7160|r0
9080 Prepare as-built drawings|30|7080
9090 Prepare operation and maintenance manuals|25|6100,7050
9100 Clean, hand over and open extension|5|9070,9080,9090
`;

/* DEMOS-START */
/* `expected` names every activity the checks must find for the planted
   problems, by code. tests/checker-demo.js fails on one more or one fewer. */
const DEMOS = [
  {
    key: 'water', prefix: 'WTP', starts: '2025-03-02', network: WATER,
    name: 'Lake Orlin Water Treatment Plant Expansion', sector: 'Water', contractor: 'Tamberquill Construction (made up)',
    about: 'A new filter building, water tank and pump station beside a plant that must keep running. The contractor started in March 2025 and sent monthly updates from July, once the baseline was approved.',
    planted: [
      'Soft ground under the filter building delays the civil works',
      'Late switchgear drawings move the critical path from civil works to equipment delivery',
      'Eight activities lose their links in Update 2, and only some are repaired later',
      'An actual start after the data date in Update 2',
      'Foundations started before the link allowed in Update 3',
      'Update 4 deletes a commissioning test',
      'The recovery schedule cuts durations, overlaps work with negative lags and fixes the delivery date'
    ],
    asBuilt: `
2100 d=16
5000 d=22
+5000>5005 Replace soft ground with crushed rock, filter building|10|5000
5010,5100 p=5005
5200 p=5010
+3410>3412 Vendor revises and resubmits drawings, switchgear and transformers|32|3410
3420 p=3412`,
    revisions: [
      { name: 'Approved baseline', expected: { long: '3120 3220 3320 3420 3720' } },
      { name: 'Update 1', date: '2025-07-01', expected: { long: '3120 3220 3320 3420 3720' } },
      {
        name: 'Update 2', date: '2025-08-01', typed: '3110:2025-08-05',
        edit: `
+5000>5005 Replace soft ground with crushed rock, filter building|10|5000
5010,5100 p=5005
7070,9010 p=
5640 p=5630
6120 p=6110
7020 p=3430,5430
8030 p=7110,7120,7130,6010,6140
8040 p=7110,7120,7130`,
        expected: { logic: '1040 5540 5620 6070 6150 7000 7070 9010', future: '3110', negative: 25, long: '3120 3220 3320 3420 3720' }
      },
      {
        name: 'Update 3', date: '2025-09-01',
        edit: `
7070 p=3530,5430
9010 p=1040,8020
5640 p=5620,5630
8040 p=7110,7120,7130,6070
+3410>3412 Vendor revises and resubmits drawings, switchgear and transformers|32|3410
3420 p=3412
+6120>6125 Install odour control unit, sludge building|10|6120
8050 p=7110,7130,6110,6125
-5080
1030 p=5060,5090
5120 n=Pour base slab, bays 1 to 8;d=32
3020 n=Manufacture filter underdrains and nozzles, stainless steel
5660 c=so:2026-05-09`,
        expected: { logic: '5540 6150 7000', sequence: '5200', hard: '5660', negative: 35, long: '3120 3220 3320 3420 3720' }
      },
      {
        name: 'Update 4', date: '2025-10-01',
        edit: `
5200 p=5010
3420 d=100
6060 p=3650,6050SS12
-8050
8100 p=1060,6125
+7060>7065 Hire and connect temporary generators for testing|10|7050`,
        expected: { logic: '5540 6150 7000 7065', hard: '5660', negative: 33, long: '3120 3220 3320 3420 3720' }
      },
      {
        name: 'Recovery schedule', date: '2025-10-15',
        edit: `
3420 d=92
3430 d=6;c=fo:2026-03-08
7040 d=18;p=7010,7020-4,7030-6
7050 d=10
7110 p=7065,7080,7090-5
8090 d=5
9030 d=8;p=6140,8110-4,8020`,
        expected: { logic: '5540 6150 7000', leads: '7040 7110 9030', hard: '3430 5660', long: '3120 3220 3320 3420 3720' }
      }
    ]
  },
  {
    key: 'road', prefix: 'KVR', starts: '2025-01-05', network: ROAD,
    name: 'Kestrel Vale Road and Bridge Upgrade', sector: 'Government infrastructure', contractor: 'Harrowmere Civil Works (made up)',
    about: 'Nine kilometres of road rebuilt in two sections, with a new six-span river bridge. The update is taken nine months into a sixteen-month contract.',
    planted: [
      'A mandatory date on the bridge opening hides the delay to the bridge',
      'Three activities have nothing after them',
      'Negative lags pull deck and handover work forward',
      'Section 2 excavation started before the drains it waits for were finished'
    ],
    asBuilt: `
5010 d=33
+5020>5025 Repair cofferdam after river flood|12|5020
5050 p=5025,5040
7020 p=6050-10,7010`,
    revisions: [
      { name: 'Approved baseline', expected: { long: '4040 4060' } },
      {
        name: 'Update 9', date: '2025-10-01',
        edit: `
+5020>5025 Repair cofferdam after river flood|12|5020
5050 p=5025,5040
5140 p=5120,5130-10
5150 p=5140
8070 p=7150
9030 p=9020-5
9050 p=9000,9040
1030 c=mf:2026-03-16`,
        expected: { logic: '5085 8060 9010', leads: '5140 9030', hard: '1030', sequence: '7020', negative: 12, long: '4060' }
      }
    ]
  },
  {
    key: 'mine', prefix: 'CFM', starts: '2025-06-01', network: MINE,
    name: 'Copperfen Mine Expansion, Stage 2', sector: 'Mining', contractor: 'Dunmarrow Process Plant Builders (made up)',
    about: 'A new crusher, conveyor, mill and tailings dam for an open pit copper mine. The update is taken nine months into a nineteen-month contract, with the mill still in the factory.',
    planted: [
      'A rejected mill casting makes the finish later than the contract allows',
      'Three activities have nothing after them',
      'An actual start after the data date',
      'Dam fill started before the overburden it needs was removed',
      'A negative lag and a fixed grid connection date'
    ],
    asBuilt: `
6410 p=5020-15,6400`,
    revisions: [
      { name: 'Approved baseline', expected: { long: '3010 3110 3210 3310' } },
      {
        name: 'Update 9', date: '2026-03-01', typed: '3220:2026-03-04',
        edit: `
+3110>3115 Recast and machine mill end cap after failed inspection|34|3110
3120 p=3115
6450 p=6430
9030 p=9010,9020
8020 p=6350,6450,7035,8010-6
7060 c=so:2026-07-12`,
        expected: { logic: '6360 6440 8050', leads: '8020', hard: '7060', future: '3220', sequence: '6410', negative: 16, long: '3110 3310' }
      }
    ]
  },
  {
    key: 'airport', prefix: 'PEA', starts: '2025-02-02', network: AIRPORT,
    name: 'Port Ellory Airport Terminal Extension', sector: 'Airports', contractor: 'Vantrybrook Building Group (made up)',
    about: 'An eight-gate pier joined to a terminal that stays open. The update is taken twelve months into a twenty-three-month contract, as the steel frame is finished.',
    planted: [
      'Slow piling and rain damage push the opening past the contract date',
      'Four activities have nothing after them',
      'Internal walls planned before the building is weathertight, using a negative lag',
      'Roof panels started before the level 2 slab was finished',
      'A fixed date for the licensing inspection'
    ],
    asBuilt: `
4010 d=38
4130 d=32
5000 p=3210,4130-20`,
    revisions: [
      { name: 'Approved baseline', expected: { long: '3210 3310 3410 3610' } },
      {
        name: 'Update 12', date: '2026-02-01',
        edit: `
+4140>4145 Repair fire protection damaged by rain|10|4140
5010 p=3210,4145
1020 p=5020
8000 p=1020-12,4130
9000 p=6070,6100,6060,8020
9030 p=1040,8040,9010
9040 p=9020-5,9030,8060
9070 p=1050;c=so:2026-12-06`,
        expected: { logic: '5040 6090 7160 8050', leads: '8000 9040', hard: '9070', sequence: '5000', negative: 26, long: '3310' }
      }
    ]
  }
];
/* DEMOS-END */

/* ── from text to schedule ───────────────────────────────────────── */

/* Public holidays of the made-up country, plus one Saturday worked instead. */
const HOLIDAYS = ('2025-01-01 2025-03-30 2025-03-31 2025-04-01 2025-06-05 2025-06-08 2025-06-09 2025-06-10 2025-11-16 '
  + '2026-01-01 2026-03-19 2026-03-22 2026-03-23 2026-05-26 2026-05-27 2026-05-28 2026-05-31 2026-11-15 2027-01-03 2027-03-09 2027-03-10 2027-03-11').split(' ').map(parseIsoDay);
const calendars = () => {
  const off = extra => new Map([...HOLIDAYS.map(day => [day, false]), ...extra]);
  return new Map([
    makeCalendar({ id: '5', name: 'Office and factory, 5 days, Sunday to Thursday', week: [true, true, true, true, true, false, false], exceptions: off([[parseIsoDay('2025-06-14'), true]]) }),
    makeCalendar({ id: '6', name: 'Site, 6 days, Friday off', hours: 10, week: [true, true, true, true, true, false, true], exceptions: off([]) }),
    makeCalendar({ id: '7', name: 'Continuous running, 7 days', week: Array(7).fill(true) })
  ].map(c => [c.id, c]));
};

const readLinks = text => (text || '').split(',').filter(Boolean).map(part => {
  const [, from, type, lag] = part.trim().match(/^(\d+)(SS|FF|SF)?([+-]?\d+)?$/);
  return { from, type: type || 'FS', lag: Number(lag || 0) };
});
const readOptions = (row, text) => {
  for (const part of (text || '').split(';').filter(Boolean)) {
    if (part === 'r0') row.bare = true;
    else if (/^k\d$/.test(part)) row.calendar = part[1];
    else row.fixed = part.split(':');
  }
  return row;
};
const readRow = (text, group) => {
  const [head, duration, links, options] = text.split('|');
  const milestone = { S: 'start', F: 'finish' }[duration];
  return readOptions({
    code: head.slice(0, 4), name: head.slice(5), type: milestone || 'task', duration: milestone ? 0 : Number(duration),
    links: readLinks(links), wbs: group.wbs, calendar: group.calendar, fixed: null, bare: false
  }, options);
};
function readNetwork(text) {
  let group;
  const rows = [];
  for (const line of lines(text)) {
    if (line[0] === '#') { const [path, calendar, words] = line.slice(2).split('|'); group = { wbs: path.split('/'), calendar, words }; }
    else {
      const row = readRow(line.replace('*', group.words), group);
      if (!row.links.length && rows.length) row.links = readLinks(rows[rows.length - 1].code);
      rows.push(row);
    }
  }
  return rows;
}

function edit(rows, text) {
  let next = rows.slice();
  for (const line of lines(text || '')) {
    if (line[0] === '-') {
      const gone = line.slice(1);
      next = next.filter(r => r.code !== gone).map(r => ({ ...r, links: r.links.filter(l => l.from !== gone) }));
    } else if (line[0] === '+') {
      const at = next.findIndex(r => r.code === line.slice(1, 5));
      next.splice(at + 1, 0, readRow(line.slice(6), next[at]));
    } else {
      const [codes, changes] = [line.slice(0, line.indexOf(' ')).split(','), line.slice(line.indexOf(' ') + 1).split(';')];
      next = next.map(r => {
        if (!codes.includes(r.code)) return r;
        const row = { ...r };
        for (const change of changes) {
          const [key, value] = [change[0], change.slice(2)];
          if (key === 'd') row.duration = Number(value);
          if (key === 'p') row.links = readLinks(value);
          if (key === 'n') row.name = value;
          if (key === 'k') row.calendar = value;
          if (key === 'c') row.fixed = value ? value.split(':') : null;
        }
        return row;
      });
    }
  }
  return next;
}

/* A repeatable number from 0 to 1 for each activity code. */
const chance = (code, salt) => { const x = Math.sin(Number(code) * 12.9898 + salt * 78.233) * 43758.5453; return x - Math.floor(x); };
const pairs = text => new Map((text || '').split(' ').filter(Boolean).map(part => [part.slice(0, 4), part.slice(5)]));
/* Points are at the start of a day, so work done by a point ends the day before. */
const lastDay = point => Math.ceil(point - 1e-9) - 1;

/* Rows, a data date and what has happened by then, turned into a schedule. */
function assemble(demo, rows, file, dataDate, happened, base) {
  const place = new Map(rows.map((r, i) => [r.code, i]));
  const known = calendars();
  const activities = rows.map(r => {
    const real = happened && happened.get(r.code);
    const begun = !!real && real.start < dataDate;
    const done = begun && real.finish < dataDate;
    let remaining = done ? 0 : r.duration;
    if (begun && !done) {
      let days = 0;
      for (let day = dataDate; day <= real.finish; day += 1) if (isWorking(known.get(r.calendar), day)) days += 1;
      /* Site teams report a little less work left than there turns out to be. */
      remaining = Math.max(1, days - Math.min(3, Math.round(days * 0.15)));
    }
    const before = base && base.get(r.code);
    return makeActivity({
      id: `${demo.prefix}-${r.code}`, uid: r.code, name: r.name, wbs: r.wbs, type: r.type, calendar: r.calendar,
      status: done ? 'done' : begun ? 'active' : 'open', duration: r.duration, remaining,
      percent: done ? 100 : begun ? Math.max(0, (1 - remaining / r.duration) * 100) : 0,
      actualStart: begun ? real.start : null, actualFinish: done ? real.finish : null,
      baseStart: before ? before.start : null, baseFinish: before ? before.finish : null,
      constraints: r.fixed ? [{ type: r.fixed[0], date: parseIsoDay(r.fixed[1]) }] : [],
      resources: r.type !== 'task' || r.bare ? 0 : 1 + Math.floor(chance(r.code, 1) * 3), cost: 0
    });
  });
  const links = rows.flatMap((r, to) => r.links.map(l => ({ from: place.get(l.from), to, type: l.type, lag: l.lag })));
  const schedule = makeSchedule({
    format: 'xer', file, activities, links, calendars: known,
    project: { id: demo.prefix, name: demo.name, dataDate, dataDateFrom: 'file' }
  });
  const cpm = calculate(schedule);
  if (!cpm.ok) throw new Error(`${demo.key}: ${cpm.reason}`);
  const path = new Set(cpm.path);
  activities.forEach((a, i) => {
    a.longest = path.has(i);
    a.start = a.actualStart ?? (a.type === 'finish' ? lastDay(cpm.es[i]) : Math.floor(cpm.es[i] + 1e-9));
    a.finish = a.actualFinish ?? (a.type === 'start' ? a.start : lastDay(cpm.ef[i]));
    if (a.status === 'done') return;
    a.totalFloat = Math.round(cpm.float[i]);
    /* Free float: how far the finish can move before any successor does. */
    const time = cpm.clockOf(a);
    let free = Math.max(0, a.totalFloat);
    for (const k of cpm.net.after[i]) {
      const l = links[k];
      const next = activities[l.to];
      if (next.status !== 'open' || (l.type === 'SS' && a.status !== 'open')) continue;
      free = Math.min(free, time.between(l.type === 'SS' ? cpm.es[i] : cpm.ef[i], l.type === 'FF' ? cpm.ef[l.to] : cpm.es[l.to]) - l.lag);
    }
    a.freeFloat = Math.max(0, Math.round(free));
  });
  /* Built again so that `has` counts the dates and float just filled in. */
  return makeSchedule(schedule);
}

const datesOf = schedule => new Map(schedule.activities.map(a => [a.uid, { start: a.start, finish: a.finish }]));

/* What really happened: the full network again, on as-built durations. */
function asBuilt(demo) {
  const rows = edit(readNetwork(demo.network).map(r => {
    const swing = r.duration < 5 ? 0 : Math.round(Math.min(r.duration, 25) * (chance(r.code, 2) * 0.24 - 0.12));
    return { ...r, duration: r.duration + swing };
  }), demo.asBuilt);
  return datesOf(assemble(demo, rows.map(r => ({ ...r, fixed: null })), '', parseIsoDay(demo.starts)));
}

function buildRevision(demo, k) {
  const rows = demo.revisions.slice(0, k + 1).reduce((net, revision) => edit(net, revision.edit), readNetwork(demo.network));
  const revision = demo.revisions[k];
  if (!k) return assemble(demo, rows, revision.file, parseIsoDay(demo.starts));
  const schedule = assemble(demo, rows, revision.file, parseIsoDay(revision.date), asBuilt(demo), datesOf(buildRevision(demo, 0)));
  /* A typing mistake in the update: the date is wrong, nothing is recalculated. */
  for (const [code, date] of pairs(revision.typed)) {
    const a = schedule.activities.find(x => x.uid === code);
    a.start = a.actualStart = parseIsoDay(date);
  }
  return schedule;
}

/* ── the same schedule as a Primavera P6 .xer file ───────────────── */

/* Table and field names from Oracle's XER Import/Export Data Map Guide. An
   .xer file has no baseline dates, so those do not survive the trip. Real
   files part the calendar text with a DEL character pair. */
const clean = text => String(text ?? '').replace(/[\t\r\n\x7f]+/g, ' ').trim();
const BREAK = '\x7f\x7f';
const XER_TYPE = { task: 'TT_Task', start: 'TT_Mile', finish: 'TT_FinMile', loe: 'TT_LOE', summary: 'TT_WBS' };
const XER_STATUS = { open: 'TK_NotStart', active: 'TK_Active', done: 'TK_Complete' };
const XER_LIMIT = { so: 'CS_MSO', snlt: 'CS_MSOB', snet: 'CS_MSOA', fo: 'CS_MEO', fnlt: 'CS_MEOB', fnet: 'CS_MEOA', alap: 'CS_ALAP', ms: 'CS_MANDSTART', mf: 'CS_MANDFIN' };

/* The working day starts at 08:00, or earlier when it is longer than 8 hours,
   with an hour off at noon when the day has room for one. */
function shifts(hours) {
  const open = Math.max(0, 8 - Math.max(0, hours - 8) / 2);
  const close = open + hours + 1;
  return open < 12 && close > 13 && close < 24 ? [[open, 12], [13, close]] : [[open, open + hours]];
}
const time = hour => { const m = Math.round(hour * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

function calendarText(calendar) {
  const work = on => on ? BREAK + shifts(calendar.hours).map(([a, b], i) => `(0||${i}(s|${time(a)}|f|${time(b)})())`).join(BREAK) : '';
  const week = calendar.week.map((on, i) => `(0||${i + 1}()(${work(on)}))`).join(BREAK);
  /* Exception days count from 30 December 1899. */
  const special = [...calendar.exceptions].sort((a, b) => a[0] - b[0]).map(([day, on], i) => `(0||${i}(d|${day + 25569})(${work(on)}))`).join(BREAK);
  return `(0||CalendarData()(${BREAK}(0||DaysOfWeek()(${BREAK}${week}))${BREAK}(0||VIEW(ShowTotal|N)())${BREAK}(0||Exceptions()(${BREAK}${special}))))`;
}

function toXer(schedule) {
  const { activities, links, project } = schedule;
  const known = schedule.calendars.size ? schedule.calendars : new Map([['1', makeCalendar({ id: '1', name: 'Standard' })]]);
  const calendarOf = a => known.get(a.calendar) || known.values().next().value;
  const hours = (a, days) => days === null ? '' : Number((days * calendarOf(a).hours).toFixed(4));
  const from = (a, day) => day === null ? '' : `${isoDay(day)} ${time(shifts(calendarOf(a).hours)[0][0])}`;
  /* A day that ends at midnight would be stamped with the next date. */
  const to = (a, day) => { const end = day === null ? '' : time(shifts(calendarOf(a).hours).pop()[1]); return end && `${isoDay(day)} ${end === '00:00' ? '23:59' : end}`; };
  const either = (a, day, type) => (type === 'start' ? from : to)(a, day);
  const uid = a => a.uid || String(1001 + a.i);
  const out = [`ERMHDR\t23.12\t${isoDay(project.dataDate)}\tProject\tdemo\tDemo\tdbxDatabaseNoName\tProject Management\tUSD`];
  const table = (name, fields, rows) => out.push(`%T\t${name}`, `%F\t${fields.split(' ').join('\t')}`, ...rows.map(row => `%R\t${row.join('\t')}`));

  const wbs = new Map();
  const nodes = [['100', '1', '0', 'Y', 'WS_Open', clean(project.id) || 'P1', clean(project.name) || 'Project', '']];
  const wbsOf = path => {
    if (!path.length) return '100';
    const key = JSON.stringify(path);
    if (!wbs.has(key)) {
      const parent = wbsOf(path.slice(0, -1));
      const id = String(101 + wbs.size);
      wbs.set(key, id);
      nodes.push([id, '1', wbs.size, 'N', 'WS_Open', id, clean(path[path.length - 1]), parent]);
    }
    return wbs.get(key);
  };
  const first = activities.reduce((min, a) => a.start !== null && (min === null || a.start < min) ? a.start : min, null);
  const stamp = (day, hour) => day === null ? '' : `${isoDay(day)} ${hour}`;
  const calendarIds = [...known.keys()];

  table('PROJECT', 'proj_id proj_short_name clndr_id plan_start_date plan_end_date last_recalc_date', [
    ['1', clean(project.id) || 'P1', calendarIds[0], stamp(first, '08:00'), stamp(project.mustFinish, '17:00'), stamp(project.dataDate, '00:00')]]);
  table('CALENDAR', 'clndr_id default_flag clndr_name clndr_type day_hr_cnt week_hr_cnt clndr_data', [...known].map(([id, c], i) =>
    [id, i ? 'N' : 'Y', clean(c.name), 'CA_Base', c.hours, c.hours * c.week.filter(Boolean).length, calendarText(c)]));
  table('SCHEDOPTIONS', 'schedoptions_id proj_id sched_retained_logic sched_progress_override', [['1', '1', 'Y', 'N']]);
  const tasks = activities.map(a => {
    const open = a.status === 'open';
    const derived = a.status === 'done' ? 100 : open ? 0 : a.duration ? Math.max(0, (1 - a.remaining / a.duration) * 100) : null;
    const physical = a.percent !== null && a.percent !== derived;
    const planned = open || a.baseStart === null ? [a.start, a.finish] : [a.baseStart, a.baseFinish];
    const limits = a.constraints.filter(c => XER_LIMIT[c.type]);
    const limit = k => limits[k] ? [XER_LIMIT[limits[k].type], either(a, limits[k].date, /^(s|ms)/.test(limits[k].type) ? 'start' : 'finish')] : ['', ''];
    return [uid(a), '1', wbsOf(a.wbs), calendarOf(a).id || calendarIds[0], physical ? 'CP_Phys' : 'CP_Drtn', physical ? a.percent : 0,
      XER_TYPE[a.type], 'DT_FixedDrtn', XER_STATUS[a.status], clean(a.id), clean(a.name), hours(a, a.totalFloat), hours(a, a.freeFloat),
      hours(a, a.remaining), hours(a, a.duration), from(a, a.actualStart), either(a, a.actualFinish, a.type),
      a.status === 'done' ? '' : from(a, open ? a.start : project.dataDate), a.status === 'done' ? '' : either(a, a.finish, a.type),
      from(a, planned[0]), either(a, planned[1], a.type), ...limit(0), ...limit(1), a.longest === null ? '' : a.longest ? 'Y' : 'N'];
  });
  table('PROJWBS', 'wbs_id proj_id seq_num proj_node_flag status_code wbs_short_name wbs_name parent_wbs_id', nodes);
  const loaded = activities.some(a => a.resources !== null);
  if (loaded) table('RSRC', 'rsrc_id clndr_id rsrc_name rsrc_short_name rsrc_type active_flag', [['1', 'Crew', 'RT_Labor'], ['2', 'Plant and equipment', 'RT_Equip'], ['3', 'Supervision', 'RT_Labor']]
    .map(([id, name, type]) => [id, calendarIds[0], name, `R${id}`, type, 'Y']));
  table('TASK', 'task_id proj_id wbs_id clndr_id complete_pct_type phys_complete_pct task_type duration_type status_code task_code task_name total_float_hr_cnt free_float_hr_cnt remain_drtn_hr_cnt target_drtn_hr_cnt act_start_date act_end_date early_start_date early_end_date target_start_date target_end_date cstr_type cstr_date cstr_type2 cstr_date2 driving_path_flag', tasks);
  table('TASKPRED', 'task_pred_id task_id pred_task_id proj_id pred_proj_id pred_type lag_hr_cnt', links.map((l, k) =>
    [k + 1, uid(activities[l.to]), uid(activities[l.from]), '1', '1', `PR_${l.type}`, hours(activities[l.from], l.lag)]));
  if (loaded) {
    let next = 0;
    table('TASKRSRC', 'taskrsrc_id task_id proj_id rsrc_id target_cost', activities.flatMap(a => Array.from({ length: a.resources || 0 }, (_, k) =>
      [next += 1, uid(a), '1', k % 3 + 1, k ? 0 : a.cost || 0])));
  }
  return [...out, '%E', ''].join('\r\n');
}

/* "Update 1" of the water project becomes water-update-1.xer. */
for (const demo of DEMOS) {
  demo.revisions.forEach((revision, k) => {
    revision.file = `${demo.key}-${revision.name.toLowerCase().replace(/ /g, '-')}.xer`;
    revision.expected = Object.fromEntries(['logic', 'negative', 'future', 'hard', 'loops', 'leads', 'sequence', 'long'].map(key => {
      const found = revision.expected[key] || '';
      return [key, typeof found === 'number' ? found : found.split(' ').filter(Boolean).map(code => `${demo.prefix}-${code}`)];
    }));
    revision.build = () => buildRevision(demo, k);
  });
}

module.exports = { DEMOS, toXer };
