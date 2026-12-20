/* Hold the Line — the event deck and the opening risk register.

   This file is data only, laid out to be read and challenged for realism.
   engine.js applies it; tests/game.js validates every field.

   The player is the client's project manager on a 4-storey office building:
   $24.0M budget at completion, ten monthly progress reviews, a construction
   manager running the site, and trade packages the client lets. Each month
   draws one event from that month's phase:

     early  months 1-3    excavation, foundations, permits, early buying     3 of 8
     mid    months 4-7    steel frame, floors, envelope, services rough-in   4 of 8
     late   months 8-10   fit-out, inspections, commissioning, handover      3 of 8

   A response's `hint` is all the player sees before choosing, so hints are
   words only (the tests reject digits). `outcome` is the neutral line the
   close-out report prints for the decision. The numbers live in `effects`:

     cost      dollars added to actual cost this month; negative is a saving
     pace      { by, months, from }: change to the work rate. by: -0.05 means
               5% less of the month's planned work gets done. Lasts `months`
               months, starting `from` months after this one (default 0).
     eff       { by, months, from }: change to cost efficiency on the work
               done. by: -0.04 means that work costs about 4% more.
     conf      points of stakeholder confidence, applied now (0-100, starts 70)
     risk      a new line on the risk register, or a list of them:
               { id, name, p, cost, pace, conf, in | at, when }
                 p     percent chance it happens
                 cost  money impact: negative for a threat, positive for an
                       opportunity (money coming back)
                 in    settles this many months after this one (0 = this month)
                 at    settles in that month (1-10)
                 when  'behind' or 'over': can only happen if the project is
                       behind schedule (SPI < 1) or over budget (CPI < 1) when
                       it settles. Such a risk settles after the month's
                       progress is measured, because it depends on the result.
               If it happens, its cost, confidence and pace hit apply that
               month. Any risk still open at month 10 settles in month 10.
     mitigate  { id, p, cost, pace }: replaces those fields on a line of the
               charter register below
     conceal   a risk the register never shows: the chance that something
               kept quiet comes out. Same fields as `risk`, without an id.

   Same seed, same world: whether a given risk happens is fixed by the seed
   and the risk's id. Responses change the odds and the size of the hit, not
   the dice, which is why responses to one event may share a risk id. */

(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports && typeof require === 'function') {
    module.exports = api;
  } else {
    root.PM_GAME_EVENTS = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* The risk register on the charter. Expected monetary value at the start:
     about $0.57M of threat exposure. */
  var REGISTER = [
    {
      id: 'obstructed-ground', name: 'Contaminated or obstructed ground found in the excavation',
      p: 30, cost: -500_000, pace: { by: -0.10, months: 1 }, at: 3
    },
    {
      id: 'wet-weather', name: 'Wet-weather days beyond the programme allowance',
      p: 40, cost: -200_000, pace: { by: -0.08, months: 1 }, at: 6
    },
    {
      id: 'design-changes', name: 'Client-side design changes after construction starts',
      p: 35, cost: -400_000, pace: { by: -0.05, months: 1 }, at: 7
    },
    {
      id: 'long-lead', name: 'Long-lead electrical equipment arrives late',
      p: 30, cost: -350_000, pace: { by: -0.08, months: 1 }, at: 8
    },
    {
      id: 'commissioning', name: 'Building systems fail integrated commissioning',
      p: 30, cost: -300_000, pace: { by: -0.10, months: 1 }, conf: -4, at: 10
    }
  ];

  var EVENTS = [

    /* ── Early: months 1-3 ─────────────────────────────────────────── */

    {
      id: 'groundwater', phase: 'early',
      title: 'Groundwater in the basement dig',
      brief: 'The basement excavation has hit groundwater at 3 m; the site investigation put it at 6 m. The trade contractor\'s pumps cannot keep the dig dry, and the ground under the future raft slab is softening.',
      responses: [
        {
          id: 'dewater',
          label: 'Bring in a specialist dewatering contractor',
          hint: 'Certain cost now; the dig keeps moving, and the site drains better later.',
          effects: { cost: 130_000, pace: { by: -0.03, months: 1 }, mitigate: { id: 'wet-weather', cost: -120_000, pace: { by: -0.04, months: 1 } } },
          outcome: 'A specialist dewatering contractor installed wellpoints and site drainage, and the dig continued.'
        },
        {
          id: 'pump-on',
          label: 'Add pumps and keep digging',
          hint: 'Cheap now, but the excavation sides stay at risk.',
          effects: {
            cost: 30_000,
            risk: { id: 'excavation-collapse', name: 'Excavation side collapses in saturated ground', p: 40, cost: -800_000, pace: { by: -0.12, months: 1 }, conf: -6, in: 1 }
          },
          outcome: 'Extra pumps were added and digging continued in wet ground.'
        },
        {
          id: 'claim-investigator',
          label: 'Dewater, and claim the cost from the site investigation firm',
          hint: 'A higher cost and a slower start while the ground is re-checked; money may come back.',
          effects: {
            cost: 150_000, pace: { by: -0.06, months: 1 }, conf: 1,
            mitigate: [
              { id: 'wet-weather', cost: -120_000, pace: { by: -0.04, months: 1 } },
              { id: 'obstructed-ground', p: 10 }
            ],
            risk: { id: 'investigator-pays', name: 'Site investigation firm reimburses part of the dewatering', p: 35, cost: 100_000, in: 4 }
          },
          outcome: 'Dewatering and drainage went ahead, new boreholes were sunk, and the site investigator was notified of a claim.'
        }
      ]
    },

    {
      id: 'delivery-hours', phase: 'early',
      title: 'Restricted delivery hours',
      brief: 'The city\'s final permit adds a traffic condition: no deliveries or concrete pours before 9:00 or after 15:00, to keep the school run clear. The construction programme assumed 7:00 to 17:00.',
      responses: [
        {
          id: 'comply',
          label: 'Accept the hours and resequence deliveries',
          hint: 'No dispute, but every crew loses part of its working day.',
          effects: { pace: { by: -0.02, months: 2 }, eff: { by: -0.01, months: 2 } },
          outcome: 'Deliveries and pours were resequenced into the permitted window.'
        },
        {
          id: 'negotiate',
          label: 'Hire a traffic consultant to negotiate a longer window',
          hint: 'Fees and a short wait; the city may still say no.',
          effects: {
            cost: 40_000, pace: { by: -0.01, months: 1 },
            risk: { id: 'window-refused', name: 'City refuses a longer delivery window', p: 35, cost: -60_000, pace: { by: -0.03, months: 2 }, in: 1 }
          },
          outcome: 'A traffic consultant negotiated with the city for a longer delivery window.'
        },
        {
          id: 'ignore-hours',
          label: 'Keep the original hours and pay any fines',
          hint: 'The programme holds, as long as the neighbours stay quiet.',
          effects: {
            conceal: { name: 'Out-of-hours work draws a stop-work notice and fines', p: 60, cost: -200_000, pace: { by: -0.06, months: 1 }, conf: -15, in: 1 }
          },
          outcome: 'Deliveries and pours continued outside the permitted hours.'
        }
      ]
    },

    {
      id: 'late-drawings', phase: 'early',
      title: 'Structural drawings are late',
      brief: 'The structural engineer has issued only 60% of the steel drawings for levels 3 and 4. The fabricator needs the rest within three weeks or it gives away its shop slot.',
      responses: [
        {
          id: 'pay-engineer',
          label: 'Pay the engineer to add staff and finish on time',
          hint: 'Extra fees and a short wait; the fabricator keeps its slot.',
          effects: { cost: 60_000, pace: { by: -0.01, months: 1, from: 1 } },
          outcome: 'The engineer added staff and issued the drawings in time for fabrication.'
        },
        {
          id: 'release-slot',
          label: 'Release the slot and rebook fabrication later',
          hint: 'No extra fees, but the steel frame starts late.',
          effects: { pace: { by: -0.05, months: 2, from: 2 } },
          outcome: 'The fabrication slot was released and the steel rebooked later.'
        },
        {
          id: 'fabricator-details',
          label: 'Have the fabricator\'s detailers finish the connections',
          hint: 'Cheaper and quick, but design responsibility gets blurred.',
          effects: {
            cost: 20_000,
            risk: { id: 'connection-errors', name: 'Fabricator-designed connections fail checks on site', p: 25, cost: -250_000, pace: { by: -0.06, months: 1 }, in: 3 }
          },
          outcome: 'The fabricator\'s detailers completed the connection design for the engineer to review.'
        }
      ]
    },

    {
      id: 'fibre-strike', phase: 'early',
      title: 'Unmarked fibre cable cut',
      brief: 'An excavator has cut a fibre-optic duct that was on no utility drawing. The carrier that owns it does not know yet, and the trade contractor says it can splice the cable overnight.',
      responses: [
        {
          id: 'report-rescan',
          label: 'Report it to the carrier and rescan the site for buried services',
          hint: 'A lost week and a survey bill; fewer surprises left underground.',
          effects: { cost: 60_000, pace: { by: -0.04, months: 1 }, conf: 3, mitigate: { id: 'obstructed-ground', p: 10 } },
          outcome: 'The strike was reported to the carrier and the site was rescanned for buried services and obstructions.'
        },
        {
          id: 'report',
          label: 'Report it to the carrier and keep digging',
          hint: 'Honest and quick, but other unmarked services may be down there.',
          effects: {
            cost: 40_000, conf: 2,
            risk: { id: 'second-strike', name: 'Another unmarked service is hit', p: 35, cost: -150_000, pace: { by: -0.04, months: 1 }, conf: -3, in: 1 }
          },
          outcome: 'The strike was reported to the carrier and excavation continued.'
        },
        {
          id: 'splice-quietly',
          label: 'Splice it overnight and say nothing',
          hint: 'Cheapest and fastest, if the carrier never traces the fault.',
          effects: {
            cost: 15_000,
            conceal: { name: 'The carrier traces the outage to the site', p: 60, cost: -350_000, conf: -25, in: 2 }
          },
          outcome: 'The cable was spliced overnight and the carrier was not told.'
        }
      ]
    },

    {
      id: 'switchgear', phase: 'early',
      title: 'Switchgear lead time doubles',
      brief: 'The electrical subcontractor reports that the main switchgear lead time has gone from 16 weeks to 30. Without it the building cannot be energised for commissioning.',
      responses: [
        {
          id: 'alternative-supplier',
          label: 'Move the order to a dearer supplier who can deliver on time',
          hint: 'A premium now; the energisation date holds.',
          effects: { cost: 60_000, mitigate: { id: 'long-lead', p: 10 } },
          outcome: 'The switchgear order moved to an alternative supplier at a premium.'
        },
        {
          id: 'press-supplier',
          label: 'Keep the order and press the supplier for a better slot',
          hint: 'No premium; the date now rests on the supplier.',
          effects: { mitigate: { id: 'long-lead', p: 65 } },
          outcome: 'The original order stood and the supplier was pressed for an earlier slot.'
        },
        {
          id: 'generators',
          label: 'Keep the order and book rented generators as a fallback',
          hint: 'Some cost now; a late delivery would hurt far less.',
          effects: {
            cost: 30_000,
            mitigate: { id: 'long-lead', p: 55, cost: -120_000, pace: { by: -0.02, months: 1 } }
          },
          outcome: 'The original order stood, with rented generators booked as a fallback for commissioning.'
        }
      ]
    },

    {
      id: 'steel-bids', phase: 'early',
      title: 'A suspiciously low steel bid',
      brief: 'Steel erection bids are in. The lowest is 18% below the other three, from a firm you have not used before, and the construction manager doubts it can resource the job.',
      responses: [
        {
          id: 'lowest',
          label: 'Award to the lowest bidder',
          hint: 'A real saving, if the firm copes.',
          effects: {
            eff: { by: 0.03, months: 3, from: 2 },
            risk: { id: 'erector-fails', name: 'Steel erector cannot resource the job', p: 40, cost: -1_000_000, pace: { by: -0.15, months: 2 }, conf: -5, in: 3 }
          },
          outcome: 'Steel erection was awarded to the lowest bidder.'
        },
        {
          id: 'experienced',
          label: 'Award to the experienced second-lowest bidder',
          hint: 'Pays the market rate, with few surprises.',
          effects: { conf: 1 },
          outcome: 'Steel erection was awarded to an experienced firm at the market rate.'
        },
        {
          id: 'lowest-bonded',
          label: 'Award to the lowest bidder, with a performance bond and extra supervision',
          hint: 'Most of the saving, with protection that costs a little.',
          effects: {
            cost: 30_000, eff: { by: 0.03, months: 3, from: 2 },
            risk: { id: 'erector-fails', name: 'Steel erector cannot resource the job', p: 15, cost: -300_000, pace: { by: -0.10, months: 2 }, conf: -3, in: 3 }
          },
          outcome: 'Steel erection went to the lowest bidder, backed by a performance bond and extra supervision.'
        }
      ]
    },

    {
      id: 'neighbour-cracks', phase: 'early',
      title: 'Neighbour reports cracks',
      brief: 'The owner of the older building next door says vibration from piling has cracked their walls. Their lawyer has written, threatening an injunction to stop work.',
      responses: [
        {
          id: 'survey-monitor',
          label: 'Commission a condition survey and install vibration monitors',
          hint: 'Costs money and a few days; puts facts on the table.',
          effects: {
            cost: 25_000, pace: { by: -0.02, months: 1 }, conf: 3,
            risk: { id: 'neighbour-claim', name: 'Neighbour\'s damage claim is upheld', p: 20, cost: -60_000, in: 3 }
          },
          outcome: 'A condition survey was commissioned and vibration monitors installed.'
        },
        {
          id: 'goodwill',
          label: 'Offer a goodwill payment to settle quickly',
          hint: 'Buys peace at a price, and may invite more claims.',
          effects: {
            cost: 80_000, conf: 1,
            risk: { id: 'copycat-claims', name: 'Other neighbours lodge damage claims', p: 25, cost: -60_000, in: 2 }
          },
          outcome: 'A goodwill payment was offered to the neighbour.'
        },
        {
          id: 'deny',
          label: 'Deny liability and pass it to the insurer',
          hint: 'No cost today, but a court could stop the piling rig.',
          effects: {
            conf: -2,
            risk: { id: 'injunction', name: 'Court grants an injunction halting piling', p: 35, cost: -400_000, pace: { by: -0.15, months: 1 }, conf: -8, in: 1 }
          },
          outcome: 'Liability was denied and the claim passed to the insurer.'
        }
      ]
    },

    {
      id: 'lender-report', phase: 'early',
      title: 'The lender wants the full picture',
      brief: 'The lender\'s monitoring surveyor will not release the next drawdown without a cost report, a forecast and the risk register. The construction manager suggests keeping the register "internal".',
      responses: [
        {
          id: 'full-report',
          label: 'Send the full report, risk register included',
          hint: 'Transparent; the lender sees every exposure.',
          effects: { cost: 10_000, conf: 4 },
          outcome: 'The full cost report, forecast and risk register went to the lender.'
        },
        {
          id: 'summary',
          label: 'Send a summary and offer to walk the surveyor through it',
          hint: 'Less on paper, but the surveyor may hold the money until it sees more.',
          effects: {
            conf: -1,
            risk: { id: 'drawdown-held', name: 'Lender holds the drawdown pending more detail', p: 40, cost: -60_000, conf: -4, in: 1 }
          },
          outcome: 'A summary report went to the lender with an offer of a walkthrough.'
        },
        {
          id: 'optimistic',
          label: 'Report against the optimistic forecast and leave the risks out',
          hint: 'The drawdown goes through now; awkward if the surveyor digs.',
          effects: {
            conf: 3,
            conceal: { name: 'The lender\'s surveyor finds risks left out of the report', p: 55, cost: -250_000, conf: -25, in: 3 }
          },
          outcome: 'The report used the optimistic forecast and left the risks out.'
        }
      ]
    },

    /* ── Mid: months 4-7 ───────────────────────────────────────────── */

    {
      id: 'crane-fault', phase: 'mid',
      title: 'Tower crane fails inspection',
      brief: 'The weekly inspection found a crack in the tower crane\'s slewing ring. The supplier needs two weeks to fit a replacement, right in the middle of steel erection.',
      responses: [
        {
          id: 'mobile-crane',
          label: 'Hire a mobile crane until the repair is done',
          hint: 'An expensive hire; erection keeps going.',
          effects: { cost: 80_000, pace: { by: -0.02, months: 1 } },
          outcome: 'A mobile crane was hired for the repair period.'
        },
        {
          id: 'mobile-and-gang',
          label: 'Hire a mobile crane and add a second steel gang to catch up',
          hint: 'Costs the most and crowds the site; claws back time on the frame.',
          effects: { cost: 160_000, pace: { by: 0.04, months: 1 }, eff: { by: -0.02, months: 1 } },
          outcome: 'A mobile crane and a second steel gang were brought in.'
        },
        {
          id: 'pause-steel',
          label: 'Stand the steel gang down and pull other work forward',
          hint: 'No hire, but the frame slips and crews work out of sequence.',
          effects: { pace: { by: -0.07, months: 1 }, eff: { by: -0.02, months: 1 } },
          outcome: 'Steel erection paused and other work was pulled forward.'
        },
        {
          id: 'reduced-loads',
          label: 'Keep the crane working at reduced loads until the part arrives',
          hint: 'Avoids the hire fee. Operating a failed crane breaches site safety.',
          effects: {
            pace: { by: -0.02, months: 1 },
            conceal: { name: 'The crane fails under load', p: 25, cost: -1_200_000, pace: { by: -0.25, months: 2 }, conf: -30, in: 0 }
          },
          outcome: 'You authorised reduced-load lifts while waiting for the replacement part.'
        }
      ]
    },

    {
      id: 'steel-surcharge', phase: 'mid',
      title: 'Steel price surcharge',
      brief: 'The steel supplier has invoked the price-adjustment clause in its contract: a 9% surcharge on all remaining structural steel, effective next month.',
      responses: [
        {
          id: 'pay',
          label: 'Pay the surcharge',
          hint: 'A certain cost, and no disruption.',
          effects: { cost: 140_000 },
          outcome: 'The surcharge was paid.'
        },
        {
          id: 'rationalise',
          label: 'Have the engineer rationalise the remaining sections to offset it',
          hint: 'Recovers part of the cost, but redesign takes weeks.',
          effects: { cost: 60_000, pace: { by: -0.04, months: 1 } },
          outcome: 'The engineer rationalised the remaining steel to offset the surcharge.'
        },
        {
          id: 'dispute',
          label: 'Dispute the clause and withhold the surcharge',
          hint: 'Nothing to pay today; the supplier may push your deliveries back.',
          effects: {
            risk: [
              { id: 'surcharge-upheld', name: 'Surcharge upheld, with interest', p: 65, cost: -200_000, in: 2 },
              { id: 'deliveries-slowed', name: 'Supplier pushes your deliveries back', p: 50, cost: -100_000, pace: { by: -0.08, months: 1 }, in: 1 }
            ]
          },
          outcome: 'The surcharge was disputed and withheld.'
        }
      ]
    },

    {
      id: 'crews-poached', phase: 'mid',
      title: 'Crews poached by a stadium job',
      brief: 'A stadium project across town is paying 25% over the going rate. Two of the concrete crews placing the floor slabs have walked off to join it.',
      responses: [
        {
          id: 'match-rates',
          label: 'Raise rates to keep the remaining crews',
          hint: 'Labour costs rise for the rest of the frame; progress holds.',
          effects: { eff: { by: -0.02, months: 3 } },
          outcome: 'Rates were raised to keep the remaining concrete crews.'
        },
        {
          id: 'labour-hire',
          label: 'Bring in labour-hire crews',
          hint: 'Fills the gap fast; quality and supervision are the worry.',
          effects: {
            cost: 30_000, eff: { by: -0.02, months: 2 },
            risk: { id: 'slab-rework', name: 'Slab defects from labour-hire crews need rework', p: 35, cost: -200_000, pace: { by: -0.04, months: 1 }, in: 2 }
          },
          outcome: 'Labour-hire crews filled the gap on the floor slabs.'
        },
        {
          id: 'fewer-crews',
          label: 'Carry on with fewer crews',
          hint: 'No higher rates, but the frame and everything behind it slips.',
          effects: { pace: { by: -0.08, months: 2 } },
          outcome: 'The slab pours continued with fewer crews.'
        }
      ]
    },

    {
      id: 'tenant-change', phase: 'mid',
      title: 'The tenant wants a data room',
      brief: 'The anchor tenant has asked, through the architect, for a secure data room on level 2 with a raised floor and extra cooling. Nothing is in writing yet.',
      responses: [
        {
          id: 'change-control',
          label: 'Run it through change control, priced and signed by the tenant first',
          hint: 'A slower start; cost and time are agreed before work begins.',
          effects: { pace: { by: -0.02, months: 1 }, conf: 2, mitigate: { id: 'design-changes', p: 15 } },
          outcome: 'The request went through change control and was priced and signed before work began.'
        },
        {
          id: 'absorb',
          label: 'Build it at the project\'s cost to keep the tenant happy',
          hint: 'A happy tenant, paid for from your budget.',
          effects: { cost: 180_000, conf: 4 },
          outcome: 'The data room was built at the project\'s cost as a goodwill gesture.'
        },
        {
          id: 'start-now',
          label: 'Tell the contractor to start now and agree the price later',
          hint: 'Keeps momentum; the price stays open.',
          effects: {
            conf: 2,
            risk: { id: 'unpriced-change', name: 'Unpriced data room work is disputed and absorbed', p: 65, cost: -300_000, in: 3 }
          },
          outcome: 'Work on the data room started before its price was agreed.'
        },
        {
          id: 'decline',
          label: 'Decline; the tenant can add it in its own fit-out after handover',
          hint: 'Protects budget and programme; the tenant will not be pleased.',
          effects: { conf: -5 },
          outcome: 'The request was declined and left to the tenant\'s own fit-out.'
        }
      ]
    },

    {
      id: 'scaffold-fall', phase: 'mid',
      title: 'Fall from a scaffold',
      brief: 'A labourer fell two metres from an unfinished scaffold lift and broke a wrist. The construction manager asks how far you want to take it.',
      responses: [
        {
          id: 'stand-down',
          label: 'Report it and stand the site down for a full safety reset',
          hint: 'A short stop across all trades. Retraining reduces rework later.',
          effects: { cost: 20_000, pace: { by: -0.05, months: 1 }, eff: { by: 0.06, from: 1, months: 4 }, conf: 4 },
          outcome: 'The injury was reported and the site stood down for a full safety reset.'
        },
        {
          id: 'targeted',
          label: 'Report it, retrain the scaffold crew and inspect every lift',
          hint: 'Less disruption and some efficiency gains. Wider issues may remain.',
          effects: {
            cost: 12_000, pace: { by: -0.01, months: 1 }, eff: { by: 0.04, from: 1, months: 4 }, conf: 1,
            risk: { id: 'improvement-notice', name: 'Regulator issues an improvement notice after its visit', p: 30, cost: -120_000, pace: { by: -0.05, months: 1 }, conf: -6, in: 1 }
          },
          outcome: 'The injury was reported, the scaffold crew retrained and every lift inspected.'
        },
        {
          id: 'near-miss',
          label: 'Log it as a near miss and keep the regulator out',
          hint: 'Conceals a real injury. A safety breach even if nobody finds out.',
          effects: {
            conceal: { name: 'The unreported injury comes to light', p: 60, cost: -400_000, conf: -30, in: 2 }
          },
          outcome: 'The injury was logged as a near miss and not reported to the regulator.'
        }
      ]
    },

    {
      id: 'storm-damage', phase: 'mid',
      title: 'Storm soaks materials on site',
      brief: 'Overnight winds tore the temporary covers off a storage area. Rain has soaked stacks of insulation and plasterboard awaiting installation.',
      responses: [
        {
          id: 'replace',
          label: 'Replace everything that got wet',
          hint: 'A certain cost; no doubts at handover.',
          effects: { cost: 90_000, pace: { by: -0.02, months: 1 } },
          outcome: 'All the wet materials were replaced.'
        },
        {
          id: 'dry-and-test',
          label: 'Dry it out and replace only what fails moisture tests',
          hint: 'Much cheaper now; hidden damp could surface later.',
          effects: {
            cost: 35_000,
            risk: { id: 'mould', name: 'Mould found behind finishes before handover', p: 50, cost: -280_000, conf: -5, at: 9 }
          },
          outcome: 'Wet materials were dried and only those failing moisture tests were replaced.'
        },
        {
          id: 'insurance-claim',
          label: 'Replace everything and claim on the project\'s all-risks insurance',
          hint: 'A little more upfront and a slower start. The insurer may pay most of it back.',
          effects: {
            cost: 100_000, pace: { by: -0.04, months: 1 },
            risk: { id: 'storm-claim-paid', name: 'Insurer pays the storm damage claim', p: 70, cost: 90_000, in: 2 }
          },
          outcome: 'Damaged materials were replaced and an insurance claim was lodged.'
        }
      ]
    },

    {
      id: 'mechanical-sub', phase: 'mid',
      title: 'Mechanical subcontractor in trouble',
      brief: 'Suppliers to the mechanical subcontractor say they have not been paid for ninety days, and two have stopped deliveries. Word on site is that the firm is close to insolvency.',
      responses: [
        {
          id: 'pay-suppliers',
          label: 'Pay its critical suppliers directly and deduct the payments',
          hint: 'Keeps equipment coming; ties up staff and muddies the contract.',
          effects: {
            cost: 30_000,
            risk: { id: 'mechanical-insolvency', name: 'Mechanical subcontractor becomes insolvent', p: 20, cost: -300_000, pace: { by: -0.06, months: 2 }, conf: -4, in: 2 }
          },
          outcome: 'Critical mechanical suppliers were paid directly.'
        },
        {
          id: 'standby-firm',
          label: 'Retain a replacement firm on standby for a fee',
          hint: 'A fee now; a collapse becomes a stumble instead of a fall.',
          effects: {
            cost: 50_000,
            risk: { id: 'mechanical-insolvency', name: 'Mechanical subcontractor becomes insolvent', p: 30, cost: -120_000, pace: { by: -0.02, months: 1 }, in: 2 }
          },
          outcome: 'A replacement mechanical firm was retained on standby.'
        },
        {
          id: 'watch',
          label: 'Keep paying as normal and watch closely',
          hint: 'No cost, unless the rumours are true.',
          effects: {
            risk: { id: 'mechanical-insolvency', name: 'Mechanical subcontractor becomes insolvent', p: 45, cost: -650_000, pace: { by: -0.15, months: 2 }, conf: -8, in: 2 }
          },
          outcome: 'The mechanical subcontractor was paid as normal and watched closely.'
        }
      ]
    },

    {
      id: 'board-status', phase: 'mid',
      title: 'The sponsor wants it kept calm',
      brief: 'The project board meets next week, and the sponsor is under pressure from investors. The sponsor asks you to present the status "as green as you can make it" and keep open risks off the slides.',
      responses: [
        {
          id: 'full-status',
          label: 'Present the true status and the open risks, with a plan for each',
          hint: 'An uncomfortable meeting, with nothing left to find later and a board on your side.',
          effects: { conf: 3, mitigate: { id: 'design-changes', p: 15 } },
          outcome: 'The board saw the true status, the open risks and a plan for each, and backed a design freeze.'
        },
        {
          id: 'as-asked',
          label: 'Present it as the sponsor asked',
          hint: 'A calm meeting now; a much worse one if the gap shows.',
          effects: {
            conf: 5,
            conceal: { name: 'The board learns the status was understated and orders an independent review', p: 70, cost: -100_000, conf: -30, in: 2 }
          },
          outcome: 'The board saw the status as the sponsor asked, without the open risks.'
        },
        {
          id: 'appendix',
          label: 'Present a green summary with the risks in an appendix',
          hint: 'Technically disclosed, but few people read appendices.',
          effects: {
            conf: 4,
            conceal: { name: 'The board finds the risks buried in the appendix', p: 30, cost: -40_000, conf: -12, in: 2 }
          },
          outcome: 'The board saw a green summary, with the open risks in an appendix.'
        }
      ]
    },

    /* ── Late: months 8-10 ─────────────────────────────────────────── */

    {
      id: 'move-in-date', phase: 'late',
      title: 'The move-in date is fixed',
      brief: 'The anchor tenant has confirmed its move-in date for the end of month 10. Its lease gives it rent-free days for every day the building is late.',
      responses: [
        {
          id: 'overtime',
          label: 'Approve overtime and a second fit-out shift',
          hint: 'Buys back time at premium labour rates.',
          effects: {
            pace: { by: 0.10, months: 2 }, eff: { by: -0.06, months: 2 },
            risk: { id: 'late-handover', name: 'Tenant claims rent-free days for a late handover', p: 20, cost: -300_000, conf: -5, at: 10, when: 'behind' }
          },
          outcome: 'Overtime and a second fit-out shift were approved.'
        },
        {
          id: 'phased-handover',
          label: 'Negotiate a phased handover, lower floors first',
          hint: 'A concession and some negotiation; the date matters less.',
          effects: {
            cost: 40_000, conf: 2,
            risk: { id: 'late-handover', name: 'Tenant claims rent-free days for a late handover', p: 15, cost: -150_000, conf: -3, at: 10, when: 'behind' }
          },
          outcome: 'A phased handover was agreed, lower floors first.'
        },
        {
          id: 'hold-plan',
          label: 'Hold the current plan',
          hint: 'No extra spend; everything rides on the plan holding.',
          effects: {
            risk: { id: 'late-handover', name: 'Tenant claims rent-free days for a late handover', p: 50, cost: -500_000, conf: -8, at: 10, when: 'behind' }
          },
          outcome: 'The fit-out plan was left unchanged.'
        }
      ]
    },

    {
      id: 'commissioning-plan', phase: 'late',
      title: 'The commissioning plan is thin',
      brief: 'The independent commissioning agent warns that the programme leaves two weeks to test heating, cooling, controls and fire systems together. Most buildings this size need six.',
      responses: [
        {
          id: 'test-early',
          label: 'Start system-by-system testing now, floor by floor',
          hint: 'Extra engineer time and some disruption to fit-out; faults surface early.',
          effects: { cost: 50_000, pace: { by: -0.02, months: 1 }, mitigate: { id: 'commissioning', p: 10 } },
          outcome: 'System testing started early, floor by floor.'
        },
        {
          id: 'agent-on-site',
          label: 'Keep the plan, but have the agent on site full time',
          hint: 'A cheaper middle course.',
          effects: { cost: 30_000, mitigate: { id: 'commissioning', p: 20 } },
          outcome: 'The commissioning agent was placed on site full time.'
        },
        {
          id: 'keep-plan',
          label: 'Keep the plan as it stands',
          hint: 'No extra cost; any fault will be found very late.',
          effects: { mitigate: { id: 'commissioning', p: 50, cost: -500_000 } },
          outcome: 'The commissioning plan was left as it stood.'
        }
      ]
    },

    {
      id: 'defects-list', phase: 'late',
      title: 'The defects list is twice the norm',
      brief: 'The architect\'s first inspection logged 1,400 defects, about twice what a building this size usually has. Most are minor, but some are in the tenant\'s areas.',
      responses: [
        {
          id: 'snagging-crew',
          label: 'Pay for a dedicated snagging crew',
          hint: 'Costs money at premium rates; the list shrinks fast.',
          effects: { cost: 70_000, pace: { by: 0.02, months: 1 }, eff: { by: -0.01, months: 1 } },
          outcome: 'A dedicated snagging crew worked through the defects list.'
        },
        {
          id: 'trades-fix',
          label: 'Make each trade fix its own defects under its contract',
          hint: 'Costs you nothing, but trades are slow to come back.',
          effects: {
            pace: { by: -0.02, months: 1 },
            risk: { id: 'trades-no-show', name: 'Trades fail to return and defects stay open', p: 30, cost: -80_000, conf: -3, in: 1 }
          },
          outcome: 'Each trade was instructed to fix its own defects.'
        },
        {
          id: 'defer-minor',
          label: 'Defer the minor items until after handover',
          hint: 'Keeps the date; the tenant moves into an unfinished building.',
          effects: {
            conf: -4,
            risk: { id: 'rent-withheld', name: 'Tenant withholds rent over open defects', p: 40, cost: -150_000, conf: -6, at: 10 }
          },
          outcome: 'Minor defects were deferred until after handover.'
        }
      ]
    },

    {
      id: 'firestopping', phase: 'late',
      title: 'Fire inspection fails',
      brief: 'The fire authority\'s pre-occupancy inspection found gaps in the firestopping where services pass through floors and walls, on every level.',
      responses: [
        {
          id: 'fix-all',
          label: 'Bring in a specialist to fix every level before re-inspection',
          hint: 'Expensive, but the re-inspection should pass.',
          effects: { cost: 100_000, pace: { by: -0.03, months: 1 } },
          outcome: 'A firestopping specialist remediated every level before re-inspection.'
        },
        {
          id: 'fix-flagged',
          label: 'Fix only the locations the inspector flagged',
          hint: 'Cheaper; the inspector may look harder next time.',
          effects: {
            cost: 45_000,
            risk: { id: 'reinspection-fails', name: 'Fire re-inspection fails again', p: 40, cost: -150_000, pace: { by: -0.08, months: 1 }, conf: -6, in: 1 }
          },
          outcome: 'The flagged firestopping locations were fixed.'
        },
        {
          id: 'dispute-findings',
          label: 'Dispute the findings with a fire engineer\'s report',
          hint: 'Costs a report and some goodwill; might avoid much of the work.',
          effects: {
            cost: 25_000, conf: -2,
            risk: { id: 'findings-upheld', name: 'Authority upholds its findings after the dispute', p: 65, cost: -200_000, pace: { by: -0.06, months: 1 }, conf: -4, in: 1 }
          },
          outcome: 'The findings were disputed with a fire engineer\'s report.'
        }
      ]
    },

    {
      id: 'lighting-substitute', phase: 'late',
      title: 'Cheaper light fittings offered',
      brief: 'The electrical subcontractor offers an alternative LED fitting for the remaining floors at 20% less. It looks similar, but nobody has checked its light output.',
      responses: [
        {
          id: 'check-then-accept',
          label: 'Accept after the lighting designer checks it',
          hint: 'A modest saving after a short review.',
          effects: { cost: -80_000, pace: { by: -0.02, months: 1 } },
          outcome: 'The alternative fittings were accepted after a lighting design check.'
        },
        {
          id: 'decline',
          label: 'Decline and keep the specified fittings',
          hint: 'No saving, and nothing to go wrong.',
          effects: {},
          outcome: 'The alternative fittings were declined.'
        },
        {
          id: 'accept-now',
          label: 'Accept at once to lock in the price',
          hint: 'The full saving, without the check.',
          effects: {
            cost: -120_000,
            risk: { id: 'fittings-fail', name: 'Fittings fail the light-level test and must be replaced', p: 45, cost: -300_000, pace: { by: -0.04, months: 1 }, conf: -5, in: 1 }
          },
          outcome: 'The alternative fittings were accepted without a design check.'
        }
      ]
    },

    {
      id: 'site-manager', phase: 'late',
      title: 'The site manager resigns',
      brief: 'The construction manager\'s experienced site manager has resigned and leaves in two weeks, just as fit-out peaks.',
      responses: [
        {
          id: 'retention-bonus',
          label: 'Fund a retention bonus to keep the site manager until handover',
          hint: 'Costs money; continuity holds, if the bonus is enough.',
          effects: {
            cost: 40_000,
            risk: { id: 'manager-leaves', name: 'Site manager leaves despite the bonus', p: 20, cost: -20_000, pace: { by: -0.04, months: 1 }, in: 1 }
          },
          outcome: 'A retention bonus was offered to keep the site manager until handover.'
        },
        {
          id: 'replacement',
          label: 'Require the construction manager to bring in an experienced replacement',
          hint: 'No direct cost, but the handover between managers slows things.',
          effects: { pace: { by: -0.04, months: 1 }, eff: { by: -0.02, months: 1 } },
          outcome: 'An experienced replacement site manager was brought in.'
        },
        {
          id: 'step-up',
          label: 'Let the assistant step up, with your team covering the gaps',
          hint: 'Cheap and quick; oversight is thin at the busiest time.',
          effects: {
            pace: { by: -0.01, months: 1 },
            risk: { id: 'coordination-errors', name: 'Trade coordination errors cause rework', p: 45, cost: -150_000, pace: { by: -0.03, months: 1 }, in: 1 }
          },
          outcome: 'The assistant site manager stepped up, with extra oversight from the project team.'
        }
      ]
    },

    {
      id: 'year-end-forecast', phase: 'late',
      title: 'Finance wants a final forecast',
      brief: 'The client\'s finance director needs a final cost forecast for the year-end accounts, and has said that a number above budget "would be very unhelpful".',
      responses: [
        {
          id: 'forecast',
          label: 'Report the forecast from current performance, with its drivers',
          hint: 'The number may be unwelcome, but it is defensible.',
          effects: { conf: 3 },
          outcome: 'The forecast at completion was reported from current performance, with its drivers.'
        },
        {
          id: 'range',
          label: 'Report a range, with the assumptions behind each end',
          hint: 'Takes analysis time; honest without a single hard number.',
          effects: { cost: 15_000, conf: 5 },
          outcome: 'A forecast range was reported, with the assumptions behind each end.'
        },
        {
          id: 'report-budget',
          label: 'Report the budget figure and hold the gap as risk',
          hint: 'Helpful to finance now; a problem if the final account says otherwise.',
          effects: {
            conf: 4,
            conceal: { name: 'The final account exceeds the reported forecast', p: 70, conf: -25, at: 10, when: 'over' }
          },
          outcome: 'The forecast was reported at budget, with the gap held as risk.'
        }
      ]
    },

    {
      id: 'lift-delay', phase: 'late',
      title: 'Lift installation delayed',
      brief: 'The lift installer\'s crew has been held on another job and will start three weeks late. The building cannot be occupied without working, certified lifts.',
      responses: [
        {
          id: 'weekend-work',
          label: 'Pay the installer for weekend and night work once on site',
          hint: 'Premium rates; most of the time comes back, but certification could still slip.',
          effects: {
            cost: 60_000,
            risk: { id: 'lifts-uncertified', name: 'Lifts are not certified by the move-in date', p: 10, cost: -150_000, conf: -6, at: 10 }
          },
          outcome: 'The lift installer worked weekends and nights to recover time.'
        },
        {
          id: 'keep-hoist',
          label: 'Keep the construction hoist longer and resequence around it',
          hint: 'Some hire cost and a slower fit-out; the date stays exposed.',
          effects: {
            cost: 25_000, pace: { by: -0.04, months: 1 },
            risk: { id: 'lifts-uncertified', name: 'Lifts are not certified by the move-in date', p: 25, cost: -150_000, conf: -6, at: 10 }
          },
          outcome: 'The construction hoist was kept longer and work resequenced around it.'
        },
        {
          id: 'wait',
          label: 'Wait for the crew and absorb the delay',
          hint: 'No extra spend, but certification could slip past move-in.',
          effects: {
            pace: { by: -0.02, months: 1 },
            risk: { id: 'lifts-uncertified', name: 'Lifts are not certified by the move-in date', p: 55, cost: -150_000, conf: -6, at: 10 }
          },
          outcome: 'The lift installation waited for the installer\'s crew.'
        }
      ]
    }
  ];

  return { REGISTER: REGISTER, EVENTS: EVENTS };
});
