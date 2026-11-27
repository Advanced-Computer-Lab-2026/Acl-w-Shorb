export function isExtraHoursSettlement(params) {
  return params.get('settle') === '1' || (params.has('checkout') && params.has('record'));
}
