export function VegDot({ isVeg }: { isVeg: boolean }) {
  return (
    <span
      className={`rp-veg-dot ${isVeg ? "rp-veg" : "rp-nonveg"}`}
      title={isVeg ? "Veg" : "Non-Veg"}
      aria-label={isVeg ? "Veg" : "Non-Veg"}
    />
  );
}
