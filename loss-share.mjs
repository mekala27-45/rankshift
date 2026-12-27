// Scores come from audit(). Keep policy decisions separate from review order.
export function breakdown(rows) {
  const losses = rows.filter(r => r.delta < 0).slice().sort((a,b) =>
    a.delta - b.delta || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  let total = 0
  const ranked = losses.map(({id,delta,base,candidate}) => {
    total -= delta
    return {id,base,candidate,loss:-delta,cumulative:total}
  })
  return {total, ranked:ranked.map(row=>({...row,share:row.cumulative / total}))}
}
