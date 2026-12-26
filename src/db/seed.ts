import { VegType } from "@prisma/client";
import dishes from "../../data/dishes.json";
import restaurants from "../../data/restaurants.json";
import { prisma } from "./client";

async function main() {
  const restaurantRows = restaurants.map((restaurant) => ({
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
  }));

  await prisma.restaurant.createMany({
    data: restaurantRows,
    skipDuplicates: true,
  });

  // Ensure existing rows stay in sync if the dataset changed.
  const existingRestCount = await prisma.restaurant.count();
  if (existingRestCount !== restaurants.length) {
    for (const row of restaurantRows) {
      await prisma.restaurant.upsert({
        where: { id: row.id },
        update: row,
        create: row,
      });
    }
  }

  const dishRows = dishes.map((dish) => ({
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
  }));

  const chunkSize = 500;
  for (let i = 0; i < dishRows.length; i += chunkSize) {
    const chunk = dishRows.slice(i, i + chunkSize);
    await prisma.dish.createMany({
      data: chunk,
      skipDuplicates: true,
    });
  }

  const finalRestaurants = await prisma.restaurant.count();
  const finalDishes = await prisma.dish.count();
  console.log(
    `Seeded complete. DB now has ${finalRestaurants} restaurants and ${finalDishes} dishes.`,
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
