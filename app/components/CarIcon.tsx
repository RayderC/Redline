import { carIcon, carSvg } from "@/lib/carIcons";

type Look = { icon: string; color: string; rims?: string };

/** A car's drawing in its own colors. Sits in a line of text unless given a bigger class. */
export default function CarIcon({ car, className = "car-ico" }: { car: Look; className?: string }) {
  // The markup is ours: carSvg takes only known shapes and checked colors.
  return <span className={className} role="img" aria-label={carIcon(car.icon).label} dangerouslySetInnerHTML={{ __html: carSvg(car) }} />;
}

/** The drawing and the name together. */
export function CarName({ car }: { car: Look & { name: string } }) {
  return <span className="car-line"><CarIcon car={car} /> {car.name}</span>;
}
