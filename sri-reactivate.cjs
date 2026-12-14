/** Reactivate all inactive products so they show in Stock again. */
const { PrismaClient } = require('./server/node_modules/@prisma/client')

async function main() {
  const prisma = new PrismaClient()
  try {
    const before = await prisma.product.count({ where: { active: false } })
    const r = await prisma.product.updateMany({
      where: { active: false },
      data: { active: true },
    })
    const after = await prisma.product.count({ where: { active: false } })
    const phonesZero = await prisma.product.count({
      where: {
        active: true,
        category: { in: ['NEW_PHONE', 'USED_PHONE'] },
        stockQty: 0,
      },
    })
    console.log(
      JSON.stringify({
        inactiveBefore: before,
        reactivated: r.count,
        inactiveAfter: after,
        activePhonesWithQty0: phonesZero,
      }),
    )
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
