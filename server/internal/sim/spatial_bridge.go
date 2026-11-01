package sim

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/spatial"
)

// SpatialGrid partitions 2D space into uniform cells for fast radius queries.
type SpatialGrid = spatial.SpatialGrid

// NewSpatialGrid creates a new SpatialGrid with the specified cell size.
var NewSpatialGrid = spatial.NewSpatialGrid

// Re-exported spatial and polygon utilities for seamless backwards-compatibility.
var (
	PolygonBoundingBox       = spatial.PolygonBoundingBox
	AABBIntersectsCircle     = spatial.AABBIntersectsCircle
	AABBIntersectsSegment    = spatial.AABBIntersectsSegment
	IntersectSegments        = spatial.IntersectSegments
	SegmentIntersectsPolygon = spatial.SegmentIntersectsPolygon
	PolygonSignedArea        = spatial.PolygonSignedArea
	EnsureCounterClockwise   = spatial.EnsureCounterClockwise
	ExpandPolygon            = spatial.ExpandPolygon
	PointInPolygon           = spatial.PointInPolygon
	ClosestPointOnSegment    = spatial.ClosestPointOnSegment
	ClosestPointOnPolygon    = spatial.ClosestPointOnPolygon
)
