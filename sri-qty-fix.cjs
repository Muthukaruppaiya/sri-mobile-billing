/** Set stockQty 0 → 1 for all products that still show zero. */
const { PrismaClient } = require('./server/node_modules/@prisma/client')

async function main() {
  const prisma = new PrismaClient()
  try {
    const before = await prisma.product.count({ where: { stockQty: 0 } })
    const r = await prisma.product.updateMany({
      where: { stockQty: 0 },
      data: { stockQty: 1, active: true },
    })
    const after = await prisma.product.count({ where: { stockQty: 0 } })
    const sample = await prisma.product.findMany({
      where: { stockQty: 1 },
      take: 5,
      select: { sku: true, brand: true, name: true, stockQty: true, category: true },
      orderBy: { updatedAt: 'desc' },
    })
    console.log(JSON.stringify({ zeroBefore: before, updated: r.count, zeroAfter: after, sample }, null, 2))
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
