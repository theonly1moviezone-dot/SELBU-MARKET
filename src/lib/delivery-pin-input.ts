export function isDeliveryPin(value: unknown): value is string {
  return typeof value === "string" && /^\d{6}$/.test(value);
}

export function validPinConfirmation(pin: unknown, confirmation: unknown): pin is string {
  return isDeliveryPin(pin) && pin === confirmation;
}
