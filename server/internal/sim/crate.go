package sim

// CrateDefaultLifetimeSec is the standard 120-second lifespan of floating loot.
const CrateDefaultLifetimeSec float32 = 120.0

// StepCrates updates crate decay timers and despawns expired crates.
func StepCrates(world *World, dt float32) {
	for _, c := range world.Crates() {
		newLifetime := c.LifetimeSec() - dt
		if newLifetime <= 0 {
			world.RemoveEntity(c.ID())
		} else {
			c.SetLifetime(newLifetime)
		}
	}
}

// SpawnCrate places a new floating loot crate in the world.
func SpawnCrate(world *World, x, z float32, gold uint32, wood uint16) *CrateEntity {
	crate := NewCrateEntity(world.AllocID(), x, z, gold, wood)
	world.AddEntity(crate)
	return crate
}
