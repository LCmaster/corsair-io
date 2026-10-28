package protocol_test

import (
	"bytes"
	"errors"
	"math"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
)

func TestReaderPrimitives(t *testing.T) {
	buf := []byte{
		0x12,       // u8
		0xef,       // i8 (-17)
		0x34, 0x12, // u16 (0x1234 = 4660)
		0x78, 0x56, 0x34, 0x12, // u32 (0x12345678)
		0x00, 0x00, 0x80, 0x3f, // f32 (1.0)
	}

	r := protocol.NewReader(buf)
	u8, err := r.ReadUint8()
	if err != nil || u8 != 0x12 {
		t.Fatalf("ReadUint8 error: %v, got %x", err, u8)
	}

	i8, err := r.ReadInt8()
	if err != nil || i8 != -17 {
		t.Fatalf("ReadInt8 error: %v, got %d", err, i8)
	}

	u16, err := r.ReadUint16()
	if err != nil || u16 != 4660 {
		t.Fatalf("ReadUint16 error: %v, got %d", err, u16)
	}

	u32, err := r.ReadUint32()
	if err != nil || u32 != 0x12345678 {
		t.Fatalf("ReadUint32 error: %v, got %x", err, u32)
	}

	f32, err := r.ReadFloat32()
	if err != nil || f32 != 1.0 {
		t.Fatalf("ReadFloat32 error: %v, got %f", err, f32)
	}

	if r.Remaining() != 0 {
		t.Fatalf("expected 0 remaining, got %d", r.Remaining())
	}

	// Reading past end returns ErrTruncated
	_, err = r.ReadUint8()
	if !errors.Is(err, protocol.ErrTruncated) {
		t.Fatalf("expected ErrTruncated, got %v", err)
	}
}

func TestReaderFloatValidation(t *testing.T) {
	// Test NaN
	nanBits := math.Float32bits(float32(math.NaN()))
	buf := make([]byte, 4)
	buf[0] = byte(nanBits)
	buf[1] = byte(nanBits >> 8)
	buf[2] = byte(nanBits >> 16)
	buf[3] = byte(nanBits >> 24)

	r := protocol.NewReader(buf)
	_, err := r.ReadFiniteFloat32()
	if !errors.Is(err, protocol.ErrInvalidValue) {
		t.Fatalf("expected ErrInvalidValue for NaN, got %v", err)
	}

	// Test +Inf
	infBits := math.Float32bits(float32(math.Inf(1)))
	buf[0] = byte(infBits)
	buf[1] = byte(infBits >> 8)
	buf[2] = byte(infBits >> 16)
	buf[3] = byte(infBits >> 24)

	r = protocol.NewReader(buf)
	_, err = r.ReadFiniteFloat32()
	if !errors.Is(err, protocol.ErrInvalidValue) {
		t.Fatalf("expected ErrInvalidValue for +Inf, got %v", err)
	}
}

func TestReaderStringValidation(t *testing.T) {
	// Length prefixed string: len 5, "Ahoy!"
	buf := append([]byte{5}, []byte("Ahoy!")...)
	r := protocol.NewReader(buf)
	s, err := r.ReadString8(10)
	if err != nil || s != "Ahoy!" {
		t.Fatalf("ReadString8 error: %v, got %q", err, s)
	}

	// Oversize string: length 15 > max 10
	oversizeBuf := append([]byte{15}, bytes.Repeat([]byte("a"), 15)...)
	r = protocol.NewReader(oversizeBuf)
	_, err = r.ReadString8(10)
	if !errors.Is(err, protocol.ErrOversize) {
		t.Fatalf("expected ErrOversize, got %v", err)
	}

	// Invalid UTF-8
	invalidUtf8 := []byte{2, 0xff, 0xfe}
	r = protocol.NewReader(invalidUtf8)
	_, err = r.ReadString8(10)
	if !errors.Is(err, protocol.ErrInvalidValue) {
		t.Fatalf("expected ErrInvalidValue for bad utf-8, got %v", err)
	}
}

func TestWriterRoundTrip(t *testing.T) {
	w := protocol.NewWriter(32)
	w.WriteUint8(0x42)
	w.WriteInt8(-42)
	w.WriteUint16(0xbeef)
	w.WriteUint32(0xdeadbeef)
	w.WriteFloat32(3.14159)
	w.WriteString8("Corsair")
	w.WriteFixedBytes([]byte{1, 2, 3, 4})

	bytesOut := w.Bytes()
	r := protocol.NewReader(bytesOut)

	u8, err := r.ReadUint8()
	if err != nil || u8 != 0x42 {
		t.Fatalf("u8 error: %v, got %x", err, u8)
	}

	i8, err := r.ReadInt8()
	if err != nil || i8 != -42 {
		t.Fatalf("i8 error: %v, got %d", err, i8)
	}

	u16, err := r.ReadUint16()
	if err != nil || u16 != 0xbeef {
		t.Fatalf("u16 error: %v, got %x", err, u16)
	}

	u32, err := r.ReadUint32()
	if err != nil || u32 != 0xdeadbeef {
		t.Fatalf("u32 error: %v, got %x", err, u32)
	}

	f32, err := r.ReadFloat32()
	if err != nil || math.Abs(float64(f32-3.14159)) > 1e-5 {
		t.Fatalf("f32 error: %v, got %f", err, f32)
	}

	str, err := r.ReadString8(20)
	if err != nil || str != "Corsair" {
		t.Fatalf("str error: %v, got %q", err, str)
	}

	raw, err := r.ReadFixedBytes(4)
	if err != nil || !bytes.Equal(raw, []byte{1, 2, 3, 4}) {
		t.Fatalf("raw error: %v, got %v", err, raw)
	}

	if r.Remaining() != 0 {
		t.Fatalf("expected 0 remaining, got %d", r.Remaining())
	}
}
