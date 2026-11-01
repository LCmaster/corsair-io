package economy_test

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/economy"
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/protocol"
	"github.com/LCmaster/corsair-io/server/internal/sim"
)

func setupPortTestWorld() (*sim.World, *entity.ShipEntity, *economy.PortHandler) {
	world := sim.NewWorld(8000)
	island := config.Island{
		Id:         1,
		Name:       "Tortuga",
		X:          100,
		Z:          100,
		Radius:     200,
		DockRadius: 300,
		Catalog:    []uint8{1, 2, 3},
		Prices: map[uint8]uint16{
			1: 40,
			2: 60,
			3: 100,
		},
	}
	world.SetIslands([]config.Island{island})

	ship := world.NewShip(10, "TestCaptain", 150, 150)
	world.AddEntity(ship)

	handler := economy.NewPortHandler(world, 10000)
	return world, ship, handler
}

func TestPortHandler_UndockedRejection(t *testing.T) {
	_, ship, handler := setupPortTestWorld()

	// Ship is not docked yet
	_, err := handler.HandlePortAction(ship, &protocol.CmdPortActionPayload{
		ActionType:       protocol.PortActionDepositGold,
		QuantityOrAmount: 100,
	})
	if err != economy.ErrNotDocked {
		t.Fatalf("expected ErrNotDocked, got %v", err)
	}
}

func TestPortHandler_BankOperations(t *testing.T) {
	_, ship, handler := setupPortTestWorld()
	ship.SetDocked(true, 1)
	ship.AddGold(1500)

	// Deposit 500 gold
	payload, err := handler.HandlePortAction(ship, &protocol.CmdPortActionPayload{
		ActionType:       protocol.PortActionDepositGold,
		QuantityOrAmount: 500,
	})
	if err != nil {
		t.Fatalf("deposit failed: %v", err)
	}
	if ship.Gold() != 1000 || ship.BankGold() != 500 || payload.BankGold != 500 {
		t.Fatalf("deposit mismatch: gold=%d, bank=%d, payloadBank=%d", ship.Gold(), ship.BankGold(), payload.BankGold)
	}

	// Withdraw 200 gold
	payload, err = handler.HandlePortAction(ship, &protocol.CmdPortActionPayload{
		ActionType:       protocol.PortActionWithdrawGold,
		QuantityOrAmount: 200,
	})
	if err != nil {
		t.Fatalf("withdraw failed: %v", err)
	}
	if ship.Gold() != 1200 || ship.BankGold() != 300 || payload.BankGold != 300 {
		t.Fatalf("withdraw mismatch: gold=%d, bank=%d", ship.Gold(), ship.BankGold())
	}

	// Over-deposit beyond bank cap (cap is 10,000)
	ship.AddGold(15000)
	_, err = handler.HandlePortAction(ship, &protocol.CmdPortActionPayload{
		ActionType:       protocol.PortActionDepositGold,
		QuantityOrAmount: 15000,
	})
	if err != nil {
		t.Fatalf("large deposit failed: %v", err)
	}
	if ship.BankGold() != 10000 {
		t.Fatalf("bank gold exceeded cap: got %d, want 10000", ship.BankGold())
	}
}

func TestPortHandler_Repairs(t *testing.T) {
	_, ship, handler := setupPortTestWorld()
	ship.SetDocked(true, 1)

	// Damage ship to 50 HP (max 100)
	ship.SetHealth(50)
	ship.AddWood(10)
	ship.AddGold(200)

	// Repair 2 planks of wood (20 HP)
	payload, err := handler.HandlePortAction(ship, &protocol.CmdPortActionPayload{
		ActionType:       protocol.PortActionRepairWood,
		QuantityOrAmount: 2,
	})
	if err != nil {
		t.Fatalf("repair wood failed: %v", err)
	}
	if ship.Health() != 70 || ship.Wood() != 8 {
		t.Fatalf("repair wood mismatch: health=%d, wood=%d", ship.Health(), ship.Wood())
	}

	// Repair remaining with gold: missing 30 HP -> 3 units * 5 gold = 15 gold
	payload, err = handler.HandlePortAction(ship, &protocol.CmdPortActionPayload{
		ActionType:       protocol.PortActionRepairGold,
		QuantityOrAmount: 50,
	})
	if err != nil {
		t.Fatalf("repair gold failed: %v", err)
	}
	if ship.Health() != 100 || ship.Gold() != 185 {
		t.Fatalf("repair gold mismatch: health=%d, gold=%d", ship.Health(), ship.Gold())
	}
	_ = payload
}

func TestPortHandler_CommodityTrading(t *testing.T) {
	_, ship, handler := setupPortTestWorld()
	ship.SetDocked(true, 1)
	ship.AddGold(1000)

	// Buy 5 units of commodity 1 (price 40 -> 200 gold)
	payload, err := handler.HandlePortAction(ship, &protocol.CmdPortActionPayload{
		ActionType:       protocol.PortActionBuyCommodity,
		ItemIdOrTargetId: 1,
		QuantityOrAmount: 5,
	})
	if err != nil {
		t.Fatalf("buy commodity failed: %v", err)
	}
	if ship.Gold() != 800 || ship.CargoQty(1) != 5 || payload.CargoSlotsUsed != 5 {
		t.Fatalf("buy mismatch: gold=%d, cargoQty=%d", ship.Gold(), ship.CargoQty(1))
	}

	// Sell 2 units of commodity 1 (unit price = 40 -> 80 gold, zero penalty)
	payload, err = handler.HandlePortAction(ship, &protocol.CmdPortActionPayload{
		ActionType:       protocol.PortActionSellCommodity,
		ItemIdOrTargetId: 1,
		QuantityOrAmount: 2,
	})
	if err != nil {
		t.Fatalf("sell commodity failed: %v", err)
	}
	if ship.Gold() != 880 || ship.CargoQty(1) != 3 || payload.CargoSlotsUsed != 3 {
		t.Fatalf("sell mismatch: gold=%d, cargoQty=%d", ship.Gold(), ship.CargoQty(1))
	}

	// Buying beyond cargo hold capacity (Sloop hold is 16 slots, 3 used -> 13 max)
	_, err = handler.HandlePortAction(ship, &protocol.CmdPortActionPayload{
		ActionType:       protocol.PortActionBuyCommodity,
		ItemIdOrTargetId: 1,
		QuantityOrAmount: 20,
	})
	if err != economy.ErrCargoHoldFull {
		t.Fatalf("expected ErrCargoHoldFull, got %v", err)
	}
}

func TestPortHandler_ShipPurchasingAndUpgrades(t *testing.T) {
	_, ship, handler := setupPortTestWorld()
	ship.SetDocked(true, 1)
	ship.AddGold(5000)

	// Upgrade Hull: Tier 1 costs 150 gold -> max health goes from 100 to 120
	payload, err := handler.HandlePortAction(ship, &protocol.CmdPortActionPayload{
		ActionType:       protocol.PortActionUpgradeShip,
		ItemIdOrTargetId: 0, // Hull track
	})
	if err != nil {
		t.Fatalf("upgrade hull failed: %v", err)
	}
	if ship.Gold() != 4850 || ship.UpgradeTier(0) != 1 || ship.MaxHealth() != 120 || payload.HullTier != 1 {
		t.Fatalf("upgrade mismatch: gold=%d, hullTier=%d, maxHealth=%d", ship.Gold(), ship.UpgradeTier(0), ship.MaxHealth())
	}

	// Buy Ship Variant 3 (Raider Brig, base cost 1200 gold)
	// Current ship is Sloop Scout (base 0) + Tier 1 Hull (cost 150) -> Total value 150 -> 60% trade-in credit = 90 gold
	// Net cost = 1200 - 90 = 1110 gold.
	// Remaining gold should be 4850 - 1110 = 3740 gold.
	payload, err = handler.HandlePortAction(ship, &protocol.CmdPortActionPayload{
		ActionType:       protocol.PortActionBuyShip,
		ItemIdOrTargetId: 3,
	})
	if err != nil {
		t.Fatalf("buy ship failed: %v", err)
	}
	if ship.ShipVariant() != 3 || ship.Gold() != 3740 || payload.VariantId != 3 || payload.MaxCargoSlots != 60 {
		t.Fatalf("ship purchase mismatch: variant=%d, gold=%d, maxCargo=%d", ship.ShipVariant(), ship.Gold(), payload.MaxCargoSlots)
	}
}

func TestPortHandler_NonCatalogDumping(t *testing.T) {
	_, ship, handler := setupPortTestWorld()
	ship.SetDocked(true, 1)

	// Island 1 (Tortuga) catalog only has commodities 1, 2, 3.
	// Commodity 0 (Sugar) has base price 40 and is NOT in catalog.
	ship.AddCargo(0, 3) // Add 3 crates of unlisted Sugar
	ship.AddGold(100)

	// Attempting to buy unlisted commodity 0 should fail
	_, err := handler.HandlePortAction(ship, &protocol.CmdPortActionPayload{
		ActionType:       protocol.PortActionBuyCommodity,
		ItemIdOrTargetId: 0,
		QuantityOrAmount: 1,
	})
	if err != economy.ErrInvalidCommodity {
		t.Fatalf("expected ErrInvalidCommodity when buying unlisted good, got %v", err)
	}

	// Selling (dumping) unlisted commodity 0 should succeed at exactly base price (40 gold)
	payload, err := handler.HandlePortAction(ship, &protocol.CmdPortActionPayload{
		ActionType:       protocol.PortActionSellCommodity,
		ItemIdOrTargetId: 0,
		QuantityOrAmount: 2,
	})
	if err != nil {
		t.Fatalf("dumping unlisted commodity failed: %v", err)
	}
	// 2 crates * 40 gold = +80 gold -> 100 + 80 = 180 gold
	if ship.Gold() != 180 || ship.CargoQty(0) != 1 {
		t.Fatalf("dumping mismatch: gold=%d, cargoQty=%d", ship.Gold(), ship.CargoQty(0))
	}
	_ = payload
}

