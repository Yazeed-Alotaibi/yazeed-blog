'use strict';

var H = require('./harness');

var suites = [
  require('./assemble'),
  require('./feature-manifest'),
  require('./instrument-families'),
  require('./baseline'),
  require('./edge-cases'),
  require('./charts'),
  require('./stylesheet'),
  require('./contrast'),
  require('./redirects'),
  require('./counts'),
  require('./earned-schedule'),
  require('./calcpage-crlf'),
  require('./projects'),
  require('./prerender'),
  require('./pages'),
  require('./export'),
  require('./game'),
  require('./gamepage'),
  require('./construction'),
  require('./checker-compare'),
  require('./checker-review'),
  require('./checker-demo'),
  require('./checker-engine'),
  require('./checker-read'),
  require('./checker-network'),
  require('./checker-tree'),
  require('./checker-views'),
  require('./checker-arabic'),
  require('./checkerpage')
];

function run(pageFile, options) {
  var started = process.hrtime.bigint();
  var page = H.loadPage(pageFile);
  var passed = 0;
  var total = 0;
  var allPassed = true;
  var suiteResults = [];
  options = options || {};

  suites.forEach(function (testSuite) {
    var result;
    H.reset();
    try {
      testSuite.run(page, options);
    } catch (e) {
      H.suite('suite execution');
      H.check(testSuite.title + ' completes', false, e.stack || e.message);
    }
    result = H.stats();
    passed += result.passed;
    total += result.total;
    if (result.failures.length) allPassed = false;
    suiteResults.push({
      title: testSuite.title,
      passed: result.passed,
      total: result.total,
      failures: result.failures
    });
    if (!options.quiet) H.report(testSuite.title);
  });

  var elapsedMs = Number(process.hrtime.bigint() - started) / 1000000;
  if (!options.quiet) {
    console.log('All tests: ' + passed + '/' + total + ' passed in ' + elapsedMs.toFixed(1) + 'ms');
  }
  return {
    passed: passed,
    total: total,
    elapsedMs: elapsedMs,
    allPassed: allPassed,
    suites: suiteResults
  };
}

module.exports = { run: run };

if (require.main === module) {
  if (process.argv.length !== 2) {
    console.error('Usage: node tests/run.js');
    process.exitCode = 2;
  } else {
    var result = run('index.html');
    if (!result.allPassed) process.exitCode = 1;
  }
}
