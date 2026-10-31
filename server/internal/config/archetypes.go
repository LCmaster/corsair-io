package config

// EconomicArchetype defines an authored market profile for an island port.
type EconomicArchetype struct {
	Id         uint8
	Name       string
	Signature  []uint8 // Primary exports produced at low premium (+5% to +15% over base)
	Supporting []uint8 // Secondary goods traded at moderate premium (+25% to +40% over base)
	Imports    []uint8 // Primary consumer goods bought at high premium (+50% to +85% over base)
}

// GetEconomicArchetypes returns the 8 designer-authored economic archetypes.
// Together, across 8 islands, they allocate exactly 10 distinct goods per port (80 slots total)
// while perfectly adhering to the rarity frequency quotas:
// - Common (9 goods): 4-5 ports each (avg 4.11)
// - Regional (11 goods): 3 ports each (avg 3.00)
// - Rare (5 goods): exactly 2 ports each (avg 2.00)
func GetEconomicArchetypes() []EconomicArchetype {
	return []EconomicArchetype{
		{
			Id:   1,
			Name: "Agricultural Heartland",
			Signature: []uint8{
				4,  // Corn (Common)
				5,  // Rice (Common)
				6,  // Wheat (Common)
				10, // Honey (Common)
			},
			Supporting: []uint8{
				0, // Sugar (Regional)
				1, // Coffee (Regional)
				2, // Cocoa (Regional)
			},
			Imports: []uint8{
				7,  // Meat (Common)
				13, // Ale (Common)
				14, // Molasses (Regional)
			},
		},
		{
			Id:   2,
			Name: "Provisioning Island",
			Signature: []uint8{
				7, // Meat (Common)
				4, // Corn (Common)
				6, // Wheat (Common)
			},
			Supporting: []uint8{
				5,  // Rice (Common)
				16, // Leather (Common)
				19, // Wool (Common)
			},
			Imports: []uint8{
				10, // Honey (Common)
				13, // Ale (Common)
				17, // Charcoal (Common)
				0,  // Sugar (Regional)
			},
		},
		{
			Id:   3,
			Name: "Distillery & Tavern Port",
			Signature: []uint8{
				11, // Rum (Regional)
				14, // Molasses (Regional)
				12, // Wine (Regional)
			},
			Supporting: []uint8{
				0,  // Sugar (Regional)
				10, // Honey (Common)
				13, // Ale (Common)
			},
			Imports: []uint8{
				1, // Coffee (Regional)
				2, // Cocoa (Regional)
				3, // Tobacco (Regional)
				8, // Spices (Regional)
			},
		},
		{
			Id:   4,
			Name: "Textile & Craft Center",
			Signature: []uint8{
				15, // Cotton (Regional)
				18, // Silk (Regional)
				19, // Wool (Common)
				20, // Carpet (Regional)
			},
			Supporting: []uint8{
				16, // Leather (Common)
				17, // Charcoal (Common)
				7,  // Meat (Common)
			},
			Imports: []uint8{
				21, // Ivory (Rare 1/2)
				6,  // Wheat (Common)
				3,  // Tobacco (Regional)
			},
		},
		{
			Id:   5,
			Name: "Spice & Exotic Goods Market",
			Signature: []uint8{
				8,  // Spices (Regional)
				9,  // Vanilla (Rare 1/2)
				23, // Incense (Rare 1/2)
			},
			Supporting: []uint8{
				1, // Coffee (Regional)
				2, // Cocoa (Regional)
				3, // Tobacco (Regional)
			},
			Imports: []uint8{
				22, // Perfume (Rare 1/2)
				5,  // Rice (Common)
				4,  // Corn (Common)
				10, // Honey (Common)
			},
		},
		{
			Id:   6,
			Name: "Grand Merchant Port",
			Signature: []uint8{
				18, // Silk (Regional)
				20, // Carpet (Regional)
				12, // Wine (Regional)
			},
			Supporting: []uint8{
				11, // Rum (Regional)
				8,  // Spices (Regional)
				15, // Cotton (Regional)
			},
			Imports: []uint8{
				24, // Gems (Rare 1/2)
				22, // Perfume (Rare 2/2)
				19, // Wool (Common)
				16, // Leather (Common)
			},
		},
		{
			Id:   7,
			Name: "Maritime Supply Port",
			Signature: []uint8{
				17, // Charcoal (Common)
				16, // Leather (Common)
				19, // Wool (Common)
				7,  // Meat (Common)
			},
			Supporting: []uint8{
				4,  // Corn (Common)
				6,  // Wheat (Common)
				13, // Ale (Common)
			},
			Imports: []uint8{
				11, // Rum (Regional)
				14, // Molasses (Regional)
				15, // Cotton (Regional)
			},
		},
		{
			Id:   8,
			Name: "Exotic Freeport",
			Signature: []uint8{
				21, // Ivory (Rare 2/2)
				24, // Gems (Rare 2/2)
				9,  // Vanilla (Rare 2/2)
				23, // Incense (Rare 2/2)
			},
			Supporting: []uint8{
				18, // Silk (Regional)
				20, // Carpet (Regional)
				10, // Honey (Common)
			},
			Imports: []uint8{
				12, // Wine (Regional)
				17, // Charcoal (Common)
				5,  // Rice (Common)
			},
		},
	}
}

