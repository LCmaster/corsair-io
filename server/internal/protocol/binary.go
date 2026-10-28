package protocol

import (
	"encoding/binary"
	"fmt"
	"math"
	"unicode/utf8"
)

// Reader reads little-endian binary data from a buffer with strict bounds checks.
type Reader struct {
	buf    []byte
	offset int
}

// NewReader creates a Reader over the provided slice.
func NewReader(buf []byte) *Reader {
	return &Reader{buf: buf, offset: 0}
}

// Offset returns the current read offset.
func (r *Reader) Offset() int {
	return r.offset
}

// Remaining returns the number of unread bytes.
func (r *Reader) Remaining() int {
	return len(r.buf) - r.offset
}

func (r *Reader) require(n int) error {
	if r.offset+n > len(r.buf) {
		return fmt.Errorf("%w: needed %d bytes at offset %d, available %d", ErrTruncated, n, r.offset, len(r.buf)-r.offset)
	}
	return nil
}

// ReadUint8 reads a 1-byte unsigned integer.
func (r *Reader) ReadUint8() (uint8, error) {
	if err := r.require(1); err != nil {
		return 0, err
	}
	v := r.buf[r.offset]
	r.offset++
	return v, nil
}

// ReadInt8 reads a 1-byte signed integer.
func (r *Reader) ReadInt8() (int8, error) {
	v, err := r.ReadUint8()
	return int8(v), err
}

// ReadUint16 reads a 2-byte little-endian unsigned integer.
func (r *Reader) ReadUint16() (uint16, error) {
	if err := r.require(2); err != nil {
		return 0, err
	}
	v := binary.LittleEndian.Uint16(r.buf[r.offset:])
	r.offset += 2
	return v, nil
}

// ReadInt16 reads a 2-byte little-endian signed integer.
func (r *Reader) ReadInt16() (int16, error) {
	v, err := r.ReadUint16()
	return int16(v), err
}

// ReadUint32 reads a 4-byte little-endian unsigned integer.
func (r *Reader) ReadUint32() (uint32, error) {
	if err := r.require(4); err != nil {
		return 0, err
	}
	v := binary.LittleEndian.Uint32(r.buf[r.offset:])
	r.offset += 4
	return v, nil
}

// ReadInt32 reads a 4-byte little-endian signed integer.
func (r *Reader) ReadInt32() (int32, error) {
	v, err := r.ReadUint32()
	return int32(v), err
}

// ReadFloat32 reads a 4-byte little-endian IEEE 754 float.
func (r *Reader) ReadFloat32() (float32, error) {
	bits, err := r.ReadUint32()
	if err != nil {
		return 0, err
	}
	return math.Float32frombits(bits), nil
}

// ReadFiniteFloat32 reads a float32 and validates that it is finite (not NaN or Inf).
func (r *Reader) ReadFiniteFloat32() (float32, error) {
	f, err := r.ReadFloat32()
	if err != nil {
		return 0, err
	}
	if math.IsNaN(float64(f)) || math.IsInf(float64(f), 0) {
		return 0, fmt.Errorf("%w: non-finite float value %v", ErrInvalidValue, f)
	}
	return f, nil
}

// ReadString8 reads a string prefixed by a 1-byte length.
func (r *Reader) ReadString8(maxLength int) (string, error) {
	length, err := r.ReadUint8()
	if err != nil {
		return "", err
	}
	if int(length) > maxLength {
		return "", fmt.Errorf("%w: string length %d exceeds max %d", ErrOversize, length, maxLength)
	}
	if err := r.require(int(length)); err != nil {
		return "", err
	}
	raw := r.buf[r.offset : r.offset+int(length)]
	r.offset += int(length)
	if !utf8.Valid(raw) {
		return "", fmt.Errorf("%w: string contains invalid UTF-8", ErrInvalidValue)
	}
	return string(raw), nil
}

// ReadFixedBytes reads an exact number of bytes.
func (r *Reader) ReadFixedBytes(n int) ([]byte, error) {
	if err := r.require(n); err != nil {
		return nil, err
	}
	res := make([]byte, n)
	copy(res, r.buf[r.offset:r.offset+n])
	r.offset += n
	return res, nil
}

// Writer constructs binary packets in little-endian format.
type Writer struct {
	buf []byte
}

// NewWriter creates a Writer with pre-allocated capacity.
func NewWriter(capacity int) *Writer {
	return &Writer{
		buf: make([]byte, 0, capacity),
	}
}

// Bytes returns the written slice.
func (w *Writer) Bytes() []byte {
	return w.buf
}

// Len returns the number of written bytes.
func (w *Writer) Len() int {
	return len(w.buf)
}

// WriteUint8 writes a 1-byte unsigned integer.
func (w *Writer) WriteUint8(v uint8) {
	w.buf = append(w.buf, v)
}

// WriteInt8 writes a 1-byte signed integer.
func (w *Writer) WriteInt8(v int8) {
	w.buf = append(w.buf, byte(v))
}

// WriteUint16 writes a 2-byte little-endian unsigned integer.
func (w *Writer) WriteUint16(v uint16) {
	var b [2]byte
	binary.LittleEndian.PutUint16(b[:], v)
	w.buf = append(w.buf, b[:]...)
}

// WriteInt16 writes a 2-byte little-endian signed integer.
func (w *Writer) WriteInt16(v int16) {
	w.WriteUint16(uint16(v))
}

// WriteUint32 writes a 4-byte little-endian unsigned integer.
func (w *Writer) WriteUint32(v uint32) {
	var b [4]byte
	binary.LittleEndian.PutUint32(b[:], v)
	w.buf = append(w.buf, b[:]...)
}

// WriteInt32 writes a 4-byte little-endian signed integer.
func (w *Writer) WriteInt32(v int32) {
	w.WriteUint32(uint32(v))
}

// WriteFloat32 writes a 4-byte IEEE 754 float in little-endian.
func (w *Writer) WriteFloat32(v float32) {
	w.WriteUint32(math.Float32bits(v))
}

// WriteString8 writes a 1-byte length prefix followed by the UTF-8 bytes.
func (w *Writer) WriteString8(s string) {
	w.WriteUint8(uint8(len(s)))
	w.buf = append(w.buf, []byte(s)...)
}

// WriteFixedBytes appends raw bytes directly to the buffer.
func (w *Writer) WriteFixedBytes(p []byte) {
	w.buf = append(w.buf, p...)
}
