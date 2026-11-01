package entity

import "math"

// ProjectileEntity represents an in-flight cannonball.
type ProjectileEntity struct {
	id            uint32
	sourceID      uint32
	x             float32
	z             float32
	targetX       float32
	targetZ       float32
	speed         float32
	flightTimeSec float32
}

func NewProjectileEntity(id, sourceID uint32, x, z, targetX, targetZ, speed, flightTime float32) *ProjectileEntity {
	return &ProjectileEntity{
		id:            id,
		sourceID:      sourceID,
		x:             x,
		z:             z,
		targetX:       targetX,
		targetZ:       targetZ,
		speed:         speed,
		flightTimeSec: flightTime,
	}
}

func (p *ProjectileEntity) ID() uint32                 { return p.id }
func (p *ProjectileEntity) Type() EntityType           { return EntityProjectile }
func (p *ProjectileEntity) X() float32                 { return p.x }
func (p *ProjectileEntity) Z() float32                 { return p.z }
func (p *ProjectileEntity) TargetX() float32           { return p.targetX }
func (p *ProjectileEntity) TargetZ() float32           { return p.targetZ }
func (p *ProjectileEntity) Speed() float32             { return p.speed }
func (p *ProjectileEntity) FlightTimeSec() float32     { return p.flightTimeSec }
func (p *ProjectileEntity) SetFlightTimeSec(t float32) { p.flightTimeSec = t }
func (p *ProjectileEntity) SetPos(x, z float32)        { p.x, p.z = x, z }
func (p *ProjectileEntity) SourceID() uint32           { return p.sourceID }

func (p *ProjectileEntity) Vx() float32 {
	dx := p.targetX - p.x
	dz := p.targetZ - p.z
	dist := float32(math.Sqrt(float64(dx*dx + dz*dz)))
	if dist <= 0.001 {
		return 0
	}
	return (dx / dist) * p.speed
}

func (p *ProjectileEntity) Vz() float32 {
	dx := p.targetX - p.x
	dz := p.targetZ - p.z
	dist := float32(math.Sqrt(float64(dx*dx + dz*dz)))
	if dist <= 0.001 {
		return 0
	}
	return (dz / dist) * p.speed
}

