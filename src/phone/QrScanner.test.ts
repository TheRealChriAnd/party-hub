import { describe, expect, it } from 'vitest';
import { roomFromQr } from './QrScanner';

describe('roomFromQr', () => {
  it('reads the room from the TV join link or a bare code', () => {
    expect(roomFromQr('https://example.github.io/party-hub/?room=ABCD')).toBe('ABCD');
    expect(roomFromQr('http://192.168.1.5:5173/?room=wxyz')).toBe('WXYZ');
    expect(roomFromQr(' abcd ')).toBe('ABCD');
  });

  it('ignores other QR codes', () => {
    expect(roomFromQr('https://example.com/')).toBeNull();
    expect(roomFromQr('https://example.com/?room=AB1')).toBeNull();
    expect(roomFromQr('Hello world')).toBeNull();
    expect(roomFromQr('HELLO')).toBeNull();
  });
});
