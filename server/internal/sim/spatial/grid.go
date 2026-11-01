package spatial

import (
	"math"
	"sync"
)

type gridCellKey struct {
	cx int32
	cz int32
}

type gridItem struct {
	id   uint32
	x    float32
	z    float32
	cell gridCellKey
}

// SpatialGrid partitions 2D space into uniform cells for fast radius queries.
type SpatialGrid struct {
	cellSize float32
	mu       sync.RWMutex
	items    map[uint32]*gridItem
	cells    map[gridCellKey]map[uint32]struct{}
}

// NewSpatialGrid creates a new SpatialGrid with the specified cell size.
func NewSpatialGrid(cellSize float32) *SpatialGrid {
	if cellSize <= 0 {
		cellSize = 100.0
	}
	return &SpatialGrid{
		cellSize: cellSize,
		items:    make(map[uint32]*gridItem),
		cells:    make(map[gridCellKey]map[uint32]struct{}),
	}
}

func (g *SpatialGrid) toCell(x, z float32) gridCellKey {
	return gridCellKey{
		cx: int32(math.Floor(float64(x / g.cellSize))),
		cz: int32(math.Floor(float64(z / g.cellSize))),
	}
}

// Insert registers an entity ID at position (x, z).
func (g *SpatialGrid) Insert(id uint32, x, z float32) {
	g.mu.Lock()
	defer g.mu.Unlock()

	cell := g.toCell(x, z)
	item := &gridItem{
		id:   id,
		x:    x,
		z:    z,
		cell: cell,
	}
	g.items[id] = item

	bucket, ok := g.cells[cell]
	if !ok {
		bucket = make(map[uint32]struct{})
		g.cells[cell] = bucket
	}
	bucket[id] = struct{}{}
}

// Update updates an entity's position, moving it to a new cell if it crossed borders.
func (g *SpatialGrid) Update(id uint32, x, z float32) {
	g.mu.Lock()
	defer g.mu.Unlock()

	item, ok := g.items[id]
	if !ok {
		cell := g.toCell(x, z)
		item = &gridItem{
			id:   id,
			x:    x,
			z:    z,
			cell: cell,
		}
		g.items[id] = item
		bucket, exists := g.cells[cell]
		if !exists {
			bucket = make(map[uint32]struct{})
			g.cells[cell] = bucket
		}
		bucket[id] = struct{}{}
		return
	}

	newCell := g.toCell(x, z)
	if newCell != item.cell {
		if oldBucket, exists := g.cells[item.cell]; exists {
			delete(oldBucket, id)
			if len(oldBucket) == 0 {
				delete(g.cells, item.cell)
			}
		}

		newBucket, exists := g.cells[newCell]
		if !exists {
			newBucket = make(map[uint32]struct{})
			g.cells[newCell] = newBucket
		}
		newBucket[id] = struct{}{}
		item.cell = newCell
	}

	item.x = x
	item.z = z
}

// Remove deletes an entity from the grid.
func (g *SpatialGrid) Remove(id uint32) {
	g.mu.Lock()
	defer g.mu.Unlock()

	item, ok := g.items[id]
	if !ok {
		return
	}

	if bucket, exists := g.cells[item.cell]; exists {
		delete(bucket, id)
		if len(bucket) == 0 {
			delete(g.cells, item.cell)
		}
	}
	delete(g.items, id)
}

// QueryRadius finds all entity IDs within radius units of (cx, cz).
func (g *SpatialGrid) QueryRadius(cx, cz, radius float32) []uint32 {
	g.mu.RLock()
	defer g.mu.RUnlock()

	radiusSq := radius * radius

	minCell := g.toCell(cx-radius, cz-radius)
	maxCell := g.toCell(cx+radius, cz+radius)

	var result []uint32

	for x := minCell.cx; x <= maxCell.cx; x++ {
		for z := minCell.cz; z <= maxCell.cz; z++ {
			bucket, ok := g.cells[gridCellKey{cx: x, cz: z}]
			if !ok {
				continue
			}

			for id := range bucket {
				item := g.items[id]
				dx := item.x - cx
				dz := item.z - cz
				if dx*dx+dz*dz <= radiusSq {
					result = append(result, id)
				}
			}
		}
	}

	return result
}
