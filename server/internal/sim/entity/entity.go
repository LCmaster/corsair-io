package entity

// EntityType identifies the kind of entity in the simulation world.
type EntityType uint8

const (
	EntityShip EntityType = iota + 1
	EntityProjectile
	EntityCrate
)

// Entity is the common interface implemented by all simulated objects.
type Entity interface {
	ID() uint32
	Type() EntityType
	X() float32
	Z() float32
}

