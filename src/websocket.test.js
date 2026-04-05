import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { encodeFrame, decodeFrame, encodeText, encodeBinary, encodePing, encodePong, encodeClose, generateAcceptKey, generateClientKey, Opcode } from './websocket.js';

describe('Handshake', () => {
  it('generates accept key', () => {
    // Known test vector from RFC 6455
    assert.equal(generateAcceptKey('dGhlIHNhbXBsZSBub25jZQ=='), 's3pPLMBiTxaQ9kYGzzhZRbK+xOo=');
  });
  it('generates client key', () => {
    const key = generateClientKey();
    assert.ok(key.length > 0);
    assert.ok(Buffer.from(key, 'base64').length === 16);
  });
});

describe('Frame encoding/decoding', () => {
  it('text frame roundtrip', () => {
    const frame = encodeText('Hello');
    const decoded = decodeFrame(frame);
    assert.ok(decoded.fin);
    assert.equal(decoded.opcode, Opcode.TEXT);
    assert.equal(decoded.payload.toString('utf8'), 'Hello');
  });
  it('binary frame roundtrip', () => {
    const data = Buffer.from([1, 2, 3, 4]);
    const frame = encodeBinary(data);
    const decoded = decodeFrame(frame);
    assert.equal(decoded.opcode, Opcode.BINARY);
    assert.deepStrictEqual([...decoded.payload], [1, 2, 3, 4]);
  });
  it('masked frame', () => {
    const frame = encodeText('Hi', true);
    const decoded = decodeFrame(frame);
    assert.ok(decoded.masked);
    assert.equal(decoded.payload.toString('utf8'), 'Hi');
  });
  it('ping frame', () => {
    const frame = encodePing('test');
    const decoded = decodeFrame(frame);
    assert.equal(decoded.opcode, Opcode.PING);
  });
  it('pong frame', () => {
    const frame = encodePong('test');
    const decoded = decodeFrame(frame);
    assert.equal(decoded.opcode, Opcode.PONG);
  });
  it('close frame', () => {
    const frame = encodeClose(1000, 'bye');
    const decoded = decodeFrame(frame);
    assert.equal(decoded.opcode, Opcode.CLOSE);
    assert.equal(decoded.payload.readUInt16BE(0), 1000);
  });
  it('empty payload', () => {
    const frame = encodeText('');
    const decoded = decodeFrame(frame);
    assert.equal(decoded.length, 0);
  });
  it('medium payload (126-65535)', () => {
    const text = 'x'.repeat(200);
    const frame = encodeText(text);
    const decoded = decodeFrame(frame);
    assert.equal(decoded.payload.toString('utf8'), text);
    assert.equal(decoded.length, 200);
  });
  it('FIN bit', () => {
    const frame = encodeFrame(Opcode.TEXT, 'part1', false, false);
    const decoded = decodeFrame(frame);
    assert.ok(!decoded.fin);
  });
});

describe('Fragmentation', () => {
  it('fragment + continuation', () => {
    const frag1 = encodeFrame(Opcode.TEXT, 'Hello', false, false);
    const frag2 = encodeFrame(Opcode.CONTINUATION, ' World', false, true);
    const d1 = decodeFrame(frag1);
    const d2 = decodeFrame(frag2);
    assert.ok(!d1.fin);
    assert.ok(d2.fin);
    const full = d1.payload.toString() + d2.payload.toString();
    assert.equal(full, 'Hello World');
  });
});
