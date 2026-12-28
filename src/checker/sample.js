/* A made-up schedule for a library that does not exist. Dates and float come
   from a real critical-path calculation on a Sunday to Thursday week. Eleven
   problems are planted; tests/checker.js names each one and fails if the
   checks miss one or report anything else. */
const PM_SCHEDULE_SAMPLE = {
  name: 'Sample: community library fit-out (made up)',
  file: 'sample-schedule.xlsx',
  statusDate: '2026-06-07',
  rows: [
    ["Task ID","Task name","Duration","Start","Finish","Predecessors","Total float","Constraint type","Actual start","Actual finish","Summary","% Complete"],
    ["","Preparation","","","","","","","","","Yes",""],
    ["A100","Site handed over","0 days","2026-02-01","2026-02-01","","0 days","As Soon As Possible","2026-02-01","2026-02-01","No","100%"],
    ["A110","Contractor mobilises","10 days","2026-02-01","2026-02-12","A100","0 days","As Soon As Possible","2026-02-01","2026-02-12","No","100%"],
    ["A120","Survey existing building","8 days","2026-02-15","2026-02-24","A110","0 days","As Soon As Possible","2026-02-15","2026-02-10","No","100%"],
    ["A130","Design approved","20 days","2026-02-25","2026-03-24","A120","0 days","As Soon As Possible","2026-02-25","2026-03-24","No","100%"],
    ["A140","Building permit issued","15 days","2026-03-25","2026-04-14","A130","0 days","As Soon As Possible","2026-03-25","2026-04-14","No","100%"],
    ["","Strip-out and structure","","","","","","","","","Yes",""],
    ["A200","Strip out old interior","12 days","2026-04-15","2026-04-30","A140","0 days","As Soon As Possible","2026-04-15","2026-04-30","No","100%"],
    ["A210","Repair concrete floor","10 days","2026-05-03","2026-05-14","A200","0 days","As Soon As Possible","2026-05-03","2026-05-14","No","100%"],
    ["A220","Build partition walls","18 days","2026-05-17","2026-06-09","A210","0 days","As Soon As Possible","2026-05-17","","No","83%"],
    ["A230","Install fire stopping","8 days","2026-06-10","2026-06-21","A220","37 days","As Soon As Possible","","","No","0%"],
    ["","Building services","","","","","","","","","Yes",""],
    ["A300","Order air-conditioning units","60 days","2026-03-25","2026-06-16","A130","28 days","Start No Earlier Than","2026-03-25","","No","87%"],
    ["A310","Install ductwork","22 days","2026-06-10","2026-07-09","A220","0 days","As Soon As Possible","2026-06-10","","No","0%"],
    ["A320","Set air-conditioning units on roof","6 days","2026-07-12","2026-07-19","A300, A310","11 days","As Soon As Possible","","","No","0%"],
    ["A330","Connect air-conditioning controls","10 days","2026-07-20","2026-08-02","A320","11 days","As Soon As Possible","","","No","0%"],
    ["","Electrical","","","","","","","","","Yes",""],
    ["A400","Install electrical containment","16 days","2026-06-10","2026-07-01","A220","1 day","As Soon As Possible","","","No","0%"],
    ["A410","Pull and connect cables","20 days","2026-07-02","2026-07-29","A400","1 day","As Soon As Possible","","","No","0%"],
    ["A420","Fit light fittings","12 days","2026-08-02","2026-08-17","A410, A500","0 days","As Soon As Possible","","","No","0%"],
    ["A430","Test emergency lighting","4 days","2026-08-18","2026-08-23","A420","53 days","As Soon As Possible","","","No","0%"],
    ["A440","Install network cabinets","7 days","2026-07-05","2026-07-13","","90 days","As Soon As Possible","","","No","0%"],
    ["","Finishes","","","","","","","","","Yes",""],
    ["A500","Fix ceiling grid","15 days","2026-07-12","2026-07-30","A310, A400","0 days","As Soon As Possible","","","No","0%"],
    ["A510","Close ceiling tiles","10 days","2026-08-18","2026-08-31","A420, A330","0 days","As Soon As Possible","","","No","0%"],
    ["A520","Paint walls","14 days","2026-08-02","2026-08-19","A230, A500","8 days","As Soon As Possible","","","No","0%"],
    ["A530","Lay carpet and vinyl","12 days","2026-09-01","2026-09-16","A520, A510","0 days","As Soon As Possible","","","No","0%"],
    ["","Furniture and signs","","","","","","","","","Yes",""],
    ["A600","Order library shelving","55 days","2026-03-25","2026-06-09","A130","71 days","As Soon As Possible","2026-03-25","","No","95%"],
    ["A610","Install shelving","15 days","2026-09-17","2026-10-07","A600, A530","0 days","As Soon As Possible","","","No","0%"],
    ["A620","Install reading desks","8 days","2026-09-17","2026-09-28","A530","12 days","As Soon As Possible","","","No","0%"],
    ["A630","Fit signs","5 days","2026-08-20","2026-08-26","A520","58 days","As Soon As Possible","","","No","0%"],
    ["A640","Deliver book stock","5 days","2026-10-08","2026-10-14","A610","0 days","Must Start On","","","No","0%"],
    ["","Lift and testing","","","","","","","","","Yes",""],
    ["A700","Install lift","40 days","2026-05-17","2026-07-09","A210","-4 days","As Soon As Possible","2026-05-17","","No","38%"],
    ["A710","Certify lift","5 days","2026-07-12","2026-07-16","A700","-4 days","Must Finish On","","","No","0%"],
    ["A720","Test fire alarm","6 days","2026-09-01","2026-09-08","A410, A510","26 days","As Soon As Possible","","","No","0%"],
    ["A730","Balance air-conditioning","8 days","2026-09-01","2026-09-10","A330, A510","24 days","As Soon As Possible","","","No","0%"],
    ["","Handover","","","","","","","","","Yes",""],
    ["A800","Snag and correct defects","15 days","2026-10-15","2026-11-04","A620, A640, A720, A730, A710","0 days","As Soon As Possible","","","No","0%"],
    ["A810","Civil defence inspection","3 days","2026-11-05","2026-11-09","A800, A430","0 days","As Soon As Possible","","","No","0%"],
    ["A820","Train library staff","5 days","2026-11-10","2026-11-16","A810","0 days","As Soon As Possible","","","No","0%"],
    ["A830","Hand over manuals","4 days","2026-08-30","2026-09-02","","53 days","As Soon As Possible","","","No","0%"],
    ["A900","Library handed over","0 days","2026-11-17","2026-11-17","A820, A830","0 days","As Soon As Possible","","","No","0%"]
  ]
};

if (typeof module !== 'undefined' && module.exports) module.exports = PM_SCHEDULE_SAMPLE;
