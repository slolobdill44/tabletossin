// Run with: node --test test/image-size.test.js
// Keeps the diner backdrop small enough to load quickly: <= 500 KB, and still a
// valid PNG that is served successfully from a localhost static server.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');

var imgPath = path.join(__dirname, '..', 'assets', 'dinerandscore.png');
var MAX_BYTES = 512000;
var PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test('dinerandscore.png is at most 500 KB', function() {
  var size = fs.statSync(imgPath).size;
  assert.ok(size <= MAX_BYTES, 'dinerandscore.png is ' + size + ' bytes, limit is ' + MAX_BYTES);
});

test('dinerandscore.png loads from a local static server as a valid PNG', function(t, done) {
  var server = http.createServer(function(req, res) {
    res.writeHead(200, { 'Content-Type': 'image/png' });
    fs.createReadStream(imgPath).pipe(res);
  });
  server.listen(0, '127.0.0.1', function() {
    http.get({ host: '127.0.0.1', port: server.address().port, path: '/assets/dinerandscore.png' }, function(res) {
      var chunks = [];
      res.on('data', function(c) { chunks.push(c); });
      res.on('end', function() {
        server.close();
        try {
          var body = Buffer.concat(chunks);
          assert.strictEqual(res.statusCode, 200);
          assert.ok(body.slice(0, 8).equals(PNG_SIGNATURE), 'missing PNG signature');
          assert.strictEqual(body.readUInt32BE(16), 2736, 'width should be unchanged');
          assert.strictEqual(body.readUInt32BE(20), 1568, 'height should be unchanged');
          done();
        } catch (e) { done(e); }
      });
    }).on('error', function(e) { server.close(); done(e); });
  });
});
