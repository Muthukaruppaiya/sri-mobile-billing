/** Deactivate seed/test stock rows (do not delete). */
const { PrismaClient } = require('./server/node_modules/@prisma/client')

const TEST_IMEIS = [
  '860011122233351', // Samsung A15 demo
  '860011122233342', // Redmi Note 13 demo
  '860011122233341', // Redmi Note 13 demo
  '86797059526857', // Debug Phone Save
  '860011122233361', // Used Phone Generic
]

async function main() {
  const prisma = new PrismaClient()
  try {
    // 1) Deactivate phone units by demo IMEI
    const units = await prisma.phoneUnit.findMany({
      where: { imei: { in: TEST_IMEIS } },
      select: { id: true, imei: true, productId: true },
    })
    const unitProductIds = [...new Set(units.map((u) => u.productId))]

    // 2) Match product rows shown in screenshots (spares / accessories / empty-IMEI shells)
    const products = await prisma.product.findMany({
      where: {
        OR: [
          { id: { in: unitProductIds } },
          { brand: 'OEM', name: { in: ['Battery — Note 10', 'Display — A14'] } },
          { brand: 'Generic', name: { in: ['Tempered Glass D', 'Tempered Glass D+'] } },
          { brand: 'APPLE', name: { contains: '16 PRO' } },
          { brand: 'LAPTOP', name: { contains: 'SCL' } },
          { brand: 'Debug' },
          { brand: 'Various', name: { contains: 'Used Phone' } },
          { brand: 'Samsung', name: { contains: 'A15' }, category: 'NEW_PHONE' },
          { brand: 'Xiaomi', name: { contains: 'Redmi Note 13' }, category: 'NEW_PHONE' },
        ],
      },
      select: { id: true, sku: true, brand: true, name: true, category: true, active: true },
    })

    const productIds = products.map((p) => p.id)

    const deactivatedProducts = await prisma.product.updateMany({
      where: { id: { in: productIds } },
      data: { active: false },
    })

    // Hide demo IMEI units from stock without deleting (IN_STOCK → TRANSFERRED)
    const deactivatedUnits = await prisma.phoneUnit.updateMany({
      where: { imei: { in: TEST_IMEIS }, status: 'IN_STOCK' },
      data: { status: 'TRANSFERRED' },
    })

    const stillActive = await prisma.product.count({
      where: { id: { in: productIds }, active: true },
    })

    console.log(
      JSON.stringify(
        {
          matchedProducts: products.map((p) => ({
            sku: p.sku,
            brand: p.brand,
            name: p.name,
            category: p.category,
          })),
          matchedImeis: units.map((u) => u.imei),
          deactivatedProducts: deactivatedProducts.count,
          deactivatedUnits: deactivatedUnits.count,
          stillActive,
        },
        null,
        2,
      ),
    )
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
