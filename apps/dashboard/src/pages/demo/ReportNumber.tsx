import { CountingNumber } from "@animate-ui/react/primitives/texts/counting-number";

export function ReportNumber({ value, decimals = 0 }: { value: number; decimals?: number }) {
  return (
    <CountingNumber
      className="report-count"
      number={value}
      decimalPlaces={decimals}
      thousandSeparator=","
      inView
      inViewOnce
      transition={{ duration: 1.2, ease: "easeOut" }}
    />
  );
}
