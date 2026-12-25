import { VegType } from "@prisma/client";
import dishes from "../../data/dishes.json";
import restaurants from "../../data/restaurants.json";
import { prisma } from "./client";

async function main() {
  for (const restaurant of restaurants) {
    await prisma.restaurant.upsert({
      where: { id: restaurant.id },
      update: {
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        description: restaurant.description,
        lat: restaurant.lat,
        lng: restaurant.lng,
        rating: restaurant.rating,
        openHours: restaurant.open_hours,
        isOpen: restaurant.is_open,
        priceBand: restaurant.price_band,
      },
      create: {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        description: restaurant.description,
        lat: restaurant.lat,
        lng: restaurant.lng,
        rating: restaurant.rating,
        openHours: restaurant.open_hours,
        isOpen: restaurant.is_open,
        priceBand: restaurant.price_band,
      },
    });
  }

  for (const dish of dishes) {
    await prisma.dish.upsert({
      where: { id: dish.id },
      update: {
        restaurantId: dish.restaurant_id,
        name: dish.name,
        vegType: dish.veg_type as VegType,
        jainFriendly: dish.jain_friendly,
        spiceLevel: dish.spice_level,
        allergens: dish.allergens,
        price: dish.price,
        prepMinutes: dish.prep_minutes,
        rating: dish.rating,
      },
      create: {
        id: dish.id,
        restaurantId: dish.restaurant_id,
        name: dish.name,
        vegType: dish.veg_type as VegType,
        jainFriendly: dish.jain_friendly,
        spiceLevel: dish.spice_level,
        allergens: dish.allergens,
        price: dish.price,
        prepMinutes: dish.prep_minutes,
        rating: dish.rating,
      },
    });
  }

  console.log(
    `Seeded ${restaurants.length} restaurants and ${dishes.length} dishes.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
