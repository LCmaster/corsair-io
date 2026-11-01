package entity

// CrateEntity represents floating loot.
type CrateEntity struct {
	id          uint32
	x           float32
	z           float32
	gold        uint32
	wood        uint16
	lifetimeSec float32
	isGolden    bool
}

func NewCrateEntity(id uint32, x, z float32, gold uint32, wood uint16) *CrateEntity {
	return &CrateEntity{
		id:          id,
		x:           x,
		z:           z,
		gold:        gold,
		wood:        wood,
		lifetimeSec: 180.0,
		isGolden:    false,
	}
}

// NewGoldenCrateEntity creates an event treasure crate that does not expire on a timer.
func NewGoldenCrateEntity(id uint32, x, z float32, gold uint32) *CrateEntity {
	return &CrateEntity{
		id:          id,
		x:           x,
		z:           z,
		gold:        gold,
		wood:        0,
		lifetimeSec: -1, // Negative lifetime indicates immortality until collected
		isGolden:    true,
	}
}

func (c *CrateEntity) ID() uint32             { return c.id }
func (c *CrateEntity) Type() EntityType       { return EntityCrate }
func (c *CrateEntity) X() float32             { return c.x }
func (c *CrateEntity) Z() float32             { return c.z }
func (c *CrateEntity) Gold() uint32           { return c.gold }
func (c *CrateEntity) Wood() uint16           { return c.wood }
func (c *CrateEntity) LifetimeSec() float32   { return c.lifetimeSec }
func (c *CrateEntity) SetLifetime(lt float32) { c.lifetimeSec = lt }
func (c *CrateEntity) SetPos(x, z float32)    { c.x, c.z = x, z }
func (c *CrateEntity) IsGolden() bool         { return c.isGolden }
func (c *CrateEntity) SetGolden(g bool)       { c.isGolden = g }

