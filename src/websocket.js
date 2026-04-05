// websocket.js — WebSocket frame protocol

import { createHash, randomBytes } from 'node:crypto';

export const Opcode = { CONTINUATION: 0x0, TEXT: 0x1, BINARY: 0x2, CLOSE: 0x8, PING: 0x9, PONG: 0xA };
const MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

// ===== Handshake =====
export function generateAcceptKey(clientKey) {
  return createHash('sha1').update(clientKey + MAGIC).digest('base64');
}

export function generateClientKey() { return randomBytes(16).toString('base64'); }

// ===== Frame Encoding =====
export function encodeFrame(opcode, payload, mask = false, fin = true) {
  const data = typeof payload === 'string' ? Buffer.from(payload, 'utf8') : Buffer.from(payload);
  const parts = [];
  
  // First byte: FIN + opcode
  parts.push(Buffer.from([(fin ? 0x80 : 0x00) | opcode]));
  
  // Second byte: MASK + length
  let lenByte = mask ? 0x80 : 0x00;
  if (data.length < 126) {
    parts.push(Buffer.from([lenByte | data.length]));
  } else if (data.length <= 0xFFFF) {
    parts.push(Buffer.from([lenByte | 126, (data.length >> 8) & 0xFF, data.length & 0xFF]));
  } else {
    parts.push(Buffer.from([lenByte | 127, 0, 0, 0, 0,
      (data.length >> 24) & 0xFF, (data.length >> 16) & 0xFF, (data.length >> 8) & 0xFF, data.length & 0xFF]));
  }
  
  // Masking key + masked data
  if (mask) {
    const maskKey = randomBytes(4);
    parts.push(maskKey);
    const masked = Buffer.alloc(data.length);
    for (let i = 0; i < data.length; i++) masked[i] = data[i] ^ maskKey[i % 4];
    parts.push(masked);
  } else {
    parts.push(data);
  }
  
  return Buffer.concat(parts);
}

// ===== Frame Decoding =====
export function decodeFrame(buffer) {
  if (buffer.length < 2) throw new Error('Frame too short');
  
  let offset = 0;
  const byte1 = buffer[offset++];
  const byte2 = buffer[offset++];
  
  const fin = !!(byte1 & 0x80);
  const opcode = byte1 & 0x0F;
  const masked = !!(byte2 & 0x80);
  let length = byte2 & 0x7F;
  
  if (length === 126) {
    length = (buffer[offset] << 8) | buffer[offset + 1];
    offset += 2;
  } else if (length === 127) {
    length = 0;
    for (let i = 0; i < 8; i++) length = length * 256 + buffer[offset + i];
    offset += 8;
  }
  
  let maskKey = null;
  if (masked) { maskKey = buffer.slice(offset, offset + 4); offset += 4; }
  
  let payload = buffer.slice(offset, offset + length);
  if (masked && maskKey) {
    payload = Buffer.alloc(length);
    for (let i = 0; i < length; i++) payload[i] = buffer[offset + i] ^ maskKey[i % 4];
  }
  
  return { fin, opcode, masked, length, payload };
}

// ===== Helpers =====
export function encodeText(text, mask = false) { return encodeFrame(Opcode.TEXT, text, mask); }
export function encodeBinary(data, mask = false) { return encodeFrame(Opcode.BINARY, data, mask); }
export function encodePing(data = '', mask = false) { return encodeFrame(Opcode.PING, data, mask); }
export function encodePong(data = '', mask = false) { return encodeFrame(Opcode.PONG, data, mask); }
export function encodeClose(code = 1000, reason = '', mask = false) {
  const buf = Buffer.alloc(2 + Buffer.byteLength(reason));
  buf.writeUInt16BE(code, 0);
  buf.write(reason, 2);
  return encodeFrame(Opcode.CLOSE, buf, mask);
}
