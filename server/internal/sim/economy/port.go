package economy

import (
	"errors"
	"math"

	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/protocol"
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
)

var (
	ErrNotDocked            = errors.New("ship is not docked in safe harbor")
	ErrInsufficientGold     = errors.New("insufficient onboard gold")
	ErrInsufficientBankGold = errors.New("insufficient vault gold")
	ErrBankCapExceeded      = errors.New("deposit exceeds bank vault capacity")
	ErrInsufficientWood     = errors.New("insufficient wood planks")
	ErrCargoHoldFull        = errors.New("insufficient cargo hold capacity")
	ErrInsufficientCargo    = errors.New("insufficient cargo to sell")
	ErrInvalidUpgradeTier   = errors.New("invalid or non-sequential upgrade tier")
	ErrInvalidShipVariant   = errors.New("invalid ship variant")
	ErrTradeInOverCapacity  = errors.New("current cargo exceeds target vessel capacity")
	ErrInvalidCommodity     = errors.New("commodity not traded at this island")
)

const (
	WoodPlankBuyPrice  uint16 = 5
	WoodPlankSellPrice uint16 = 5
	DefaultBankCap     uint32 = 10000

	// Upgrade tier costs
	UpgradeTier1Cost uint32 = 150
	UpgradeTier2Cost uint32 = 400
	UpgradeTier3Cost uint32 = 1000
)

// UpgradeCost returns the gold cost to upgrade to the specified tier.
func UpgradeCost(tier uint8) uint32 {
	switch tier {
	case 1:
		return UpgradeTier1Cost
	case 2:
		return UpgradeTier2Cost
	case 3:
		return UpgradeTier3Cost
	default:
		return 0
	}
}

// CalculateShipTradeInCredit computes 60% rebate on current hull variant and installed upgrades.
func CalculateShipTradeInCredit(ship *entity.ShipEntity) uint32 {
	currentVariant := entity.GetShipVariant(ship.ShipVariant())
	totalValue := currentVariant.BaseCost

	for track := uint8(0); track < 3; track++ {
		tier := ship.UpgradeTier(track)
		for t := uint8(1); t <= tier; t++ {
			totalValue += UpgradeCost(t)
		}
	}

	return uint32(float64(totalValue) * 0.60)
}

// IslandProvider supplies island information for port interactions.
type IslandProvider interface {
	Islands() []config.Island
}

// PortHandler executes authoritative island port transactions.
type PortHandler struct {
	world   IslandProvider
	bankCap uint32
}

// NewPortHandler creates a PortHandler instance.
func NewPortHandler(world IslandProvider, bankCap uint32) *PortHandler {
	if bankCap == 0 {
		bankCap = DefaultBankCap
	}
	return &PortHandler{
		world:   world,
		bankCap: bankCap,
	}
}

// HandlePortAction dispatches a CmdPortAction and returns the updated MsgPortMarketPayload.
func (h *PortHandler) HandlePortAction(ship *entity.ShipEntity, cmd *protocol.CmdPortActionPayload) (*protocol.MsgPortMarketPayload, error) {
	if !ship.IsDocked() {
		return nil, ErrNotDocked
	}

	island, ok := h.getDockedIsland(ship)
	if !ok {
		return nil, ErrNotDocked
	}

	switch cmd.ActionType {
	case protocol.PortActionDepositGold:
		if err := h.depositGold(ship, cmd.QuantityOrAmount); err != nil {
			return nil, err
		}

	case protocol.PortActionWithdrawGold:
		if err := h.withdrawGold(ship, cmd.QuantityOrAmount); err != nil {
			return nil, err
		}

	case protocol.PortActionRepairWood:
		if err := h.repairWood(ship, uint16(cmd.QuantityOrAmount)); err != nil {
			return nil, err
		}

	case protocol.PortActionRepairGold:
		if err := h.repairGold(ship, cmd.QuantityOrAmount); err != nil {
			return nil, err
		}

	case protocol.PortActionBuyCommodity:
		if err := h.buyCommodity(ship, island, uint8(cmd.ItemIdOrTargetId), uint16(cmd.QuantityOrAmount)); err != nil {
			return nil, err
		}

	case protocol.PortActionSellCommodity:
		if err := h.sellCommodity(ship, island, uint8(cmd.ItemIdOrTargetId), uint16(cmd.QuantityOrAmount)); err != nil {
			return nil, err
		}

	case protocol.PortActionBuyShip:
		if err := h.buyShip(ship, uint8(cmd.ItemIdOrTargetId)); err != nil {
			return nil, err
		}

	case protocol.PortActionUpgradeShip:
		if err := h.upgradeShip(ship, uint8(cmd.ItemIdOrTargetId)); err != nil {
			return nil, err
		}

	default:
		return nil, protocol.ErrInvalidEnum
	}

	return h.BuildPortMarketPayload(ship)
}

func (h *PortHandler) getDockedIsland(ship *entity.ShipEntity) (config.Island, bool) {
	dockedID := ship.DockedIslandID()
	for _, isle := range h.world.Islands() {
		if uint8(isle.Id) == dockedID {
			return isle, true
		}
	}
	return config.Island{}, false
}

func (h *PortHandler) depositGold(ship *entity.ShipEntity, amount uint32) error {
	if amount == 0 || amount > ship.Gold() {
		amount = ship.Gold()
	}
	if amount == 0 {
		return nil
	}

	if ship.BankGold() >= h.bankCap {
		return ErrBankCapExceeded
	}

	availableCap := h.bankCap - ship.BankGold()
	if amount > availableCap {
		amount = availableCap
	}

	if ship.SubGold(amount) {
		ship.AddBankGold(amount)
		return nil
	}
	return ErrInsufficientGold
}

func (h *PortHandler) withdrawGold(ship *entity.ShipEntity, amount uint32) error {
	if amount == 0 || amount > ship.BankGold() {
		amount = ship.BankGold()
	}
	if amount == 0 {
		return nil
	}

	if ship.SubBankGold(amount) {
		ship.AddGold(amount)
		return nil
	}
	return ErrInsufficientBankGold
}

func (h *PortHandler) repairWood(ship *entity.ShipEntity, qty uint16) error {
	if ship.Health() >= ship.MaxHealth() {
		return nil
	}

	missingHP := ship.MaxHealth() - ship.Health()
	neededWood := uint16(math.Ceil(float64(missingHP) / 10.0))

	if qty == 0 || qty > neededWood {
		qty = neededWood
	}
	if qty > ship.Wood() {
		qty = ship.Wood()
	}
	if qty == 0 {
		return ErrInsufficientWood
	}

	ship.SubWood(qty)
	healedHP := qty * 10
	if ship.Health()+healedHP > ship.MaxHealth() {
		ship.SetHealth(ship.MaxHealth())
	} else {
		ship.SetHealth(ship.Health() + healedHP)
	}
	return nil
}

func (h *PortHandler) repairGold(ship *entity.ShipEntity, maxGold uint32) error {
	if ship.Health() >= ship.MaxHealth() {
		return nil
	}

	missingHP := ship.MaxHealth() - ship.Health()
	neededUnits := uint32(math.Ceil(float64(missingHP) / 10.0))
	neededGold := neededUnits * 5

	goldToSpend := maxGold
	if goldToSpend == 0 || goldToSpend > neededGold {
		goldToSpend = neededGold
	}
	if goldToSpend > ship.Gold() {
		goldToSpend = ship.Gold()
	}

	units := goldToSpend / 5
	if units == 0 {
		return ErrInsufficientGold
	}

	actualGold := units * 5
	ship.SubGold(actualGold)
	healedHP := uint16(units * 10)
	if ship.Health()+healedHP > ship.MaxHealth() {
		ship.SetHealth(ship.MaxHealth())
	} else {
		ship.SetHealth(ship.Health() + healedHP)
	}
	return nil
}

func (h *PortHandler) buyCommodity(ship *entity.ShipEntity, island config.Island, commodityId uint8, qty uint16) error {
	if qty == 0 {
		return nil
	}

	buyPrice, ok := island.Prices[commodityId]
	if !ok || buyPrice == 0 {
		return ErrInvalidCommodity
	}

	if ship.CargoSlotsUsed()+qty > ship.MaxCargoSlots() {
		return ErrCargoHoldFull
	}

	totalCost := uint32(qty) * uint32(buyPrice)
	if ship.Gold() < totalCost {
		return ErrInsufficientGold
	}

	ship.SubGold(totalCost)
	ship.AddCargo(commodityId, qty)
	return nil
}

func (h *PortHandler) sellCommodity(ship *entity.ShipEntity, island config.Island, commodityId uint8, qty uint16) error {
	available := ship.CargoQty(commodityId)
	if available == 0 {
		return ErrInsufficientCargo
	}

	if qty == 0 || qty > available {
		qty = available
	}

	price, inCatalog := island.Prices[commodityId]
	if !inCatalog || price == 0 {
		// Non-catalog cargo fallback dumping: sell-only at exactly global base price
		if comm, ok := config.GetCommodityByID(commodityId); ok && comm.DefaultPrice > 0 {
			price = comm.DefaultPrice
		} else {
			price = 40
		}
	}

	revenue := uint32(qty) * uint32(price)
	ship.RemoveCargo(commodityId, qty)
	ship.AddGold(revenue)
	return nil
}

func (h *PortHandler) buyShip(ship *entity.ShipEntity, targetVariantId uint8) error {
	if int(targetVariantId) >= len(entity.ShipVariants) {
		return ErrInvalidShipVariant
	}

	targetVariant := entity.GetShipVariant(targetVariantId)
	if ship.CargoSlotsUsed() > targetVariant.CargoHold {
		return ErrTradeInOverCapacity
	}

	credit := CalculateShipTradeInCredit(ship)
	var netCost uint32
	if targetVariant.BaseCost > credit {
		netCost = targetVariant.BaseCost - credit
	}

	if ship.Gold() < netCost {
		return ErrInsufficientGold
	}

	ship.SubGold(netCost)
	ship.SetShipVariant(targetVariantId)
	// Reset upgrades to tier 0 as they were refunded at 60%
	ship.SetUpgradeTier(0, 0)
	ship.SetUpgradeTier(1, 0)
	ship.SetUpgradeTier(2, 0)
	ship.SetHealth(ship.MaxHealth())
	return nil
}

func (h *PortHandler) upgradeShip(ship *entity.ShipEntity, track uint8) error {
	if track >= 3 {
		return ErrInvalidUpgradeTier
	}

	currentTier := ship.UpgradeTier(track)
	if currentTier >= 3 {
		return ErrInvalidUpgradeTier // already at max tier
	}

	targetTier := currentTier + 1
	cost := UpgradeCost(targetTier)
	if ship.Gold() < cost {
		return ErrInsufficientGold
	}

	ship.SubGold(cost)
	ship.SetUpgradeTier(track, targetTier)
	return nil
}

// BuildPortMarketPayload constructs the MsgPortMarketPayload for the ship's current port.
func (h *PortHandler) BuildPortMarketPayload(ship *entity.ShipEntity) (*protocol.MsgPortMarketPayload, error) {
	if !ship.IsDocked() {
		return nil, ErrNotDocked
	}

	island, ok := h.getDockedIsland(ship)
	if !ok {
		return nil, ErrNotDocked
	}

	var cargoSnapshots []protocol.CargoItemSnapshot
	for cid, qty := range ship.Cargo() {
		if qty > 0 {
			cargoSnapshots = append(cargoSnapshots, protocol.CargoItemSnapshot{
				CommodityId: cid,
				Quantity:    qty,
			})
		}
	}

	var catalogSnapshots []protocol.MarketItemSnapshot
	for _, cid := range island.Catalog {
		price := island.Prices[cid]
		if price == 0 {
			price = 50
		}
		catalogSnapshots = append(catalogSnapshots, protocol.MarketItemSnapshot{
			CommodityId: cid,
			BuyPrice:    price,
			SellPrice:   price,
		})
	}

	upgrades := ship.Upgrades()

	return &protocol.MsgPortMarketPayload{
		IslandId:       ship.DockedIslandID(),
		BankGold:       ship.BankGold(),
		BankCap:        h.bankCap,
		VariantId:      ship.ShipVariant(),
		HullTier:       upgrades[0],
		RiggingTier:    upgrades[1],
		CannonTier:     upgrades[2],
		CargoSlotsUsed: ship.CargoSlotsUsed(),
		MaxCargoSlots:  ship.MaxCargoSlots(),
		Cargo:          cargoSnapshots,
		Catalog:        catalogSnapshots,
		WoodBuyPrice:   WoodPlankBuyPrice,
		WoodSellPrice:  WoodPlankSellPrice,
	}, nil
}

