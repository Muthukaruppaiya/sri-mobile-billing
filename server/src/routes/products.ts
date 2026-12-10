import { Router } from 'express'
import { PhoneEventType, ProductCategory } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '../prisma.js'
import { zodMessage } from '../lib/http.js'
import { requireAuth } from '../middleware/auth.js'
import type { Request } from 'express'
import { intakePhoneUnit, uniqueSku } from '../lib/stock.js'
import { round2 } from '../lib/money.js'

export const productsRouter = Router()
productsRouter.use(requireAuth)

productsRouter.get('/', async (req, res) => {
  const category = req.query.category as ProductCategory | undefined
  const q = String(req.query.q || '').trim()

  const list = await prisma.product.findMany({
    where: {
      active: true,
      ...(category ? { category } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { sku: { contains: q, mode: 'insensitive' } },
              { brand: { contains: q, mode: 'insensitive' } },
              { model: { contains: q, mode: 'insensitive' } },
              { ram: { contains: q, mode: 'insensitive' } },
              { rom: { contains: q, mode: 'insensitive' } },
              { color: { contains: q, mode: 'insensitive' } },
              { spareType: { contains: q, mode: 'insensitive' } },
              { spareGrade: { contains: q, mode: 'insensitive' } },
              { specNote: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    orderBy: { name: 'asc' },
  })
  res.json(list)
})

const specFields = {
  ram: z.string().optional(),
  rom: z.string().optional(),
  color: z.string().optional(),
  network: z.string().optional(),
  processor: z.string().optional(),
  spareType: z.string().optional(),
  spareGrade: z.string().optional(),
  specNote: z.string().optional(),
}

productsRouter.post('/', async (req: Request, res) => {
  const body = z
    .object({
      sku: z.string().min(1).optional(),
      name: z.string().min(1),
      brand: z.string().min(1),
      model: z.string().optional(),
      category: z.nativeEnum(ProductCategory),
      taxPercent: z.number().nonnegative().default(18),
      mrp: z.number().nonnegative().optional(),
      purchasePrice: z.number().nonnegative().optional(),
      sellPrice: z.number().nonnegative().optional(),
      reorderLevel: z.number().int().nonnegative().default(2),
      location: z.string().optional(),
      imei: z.string().optional(),
      ...specFields,
    })
    .safeParse(req.body)

  if (!body.success) {
    res.status(400).json({ error: zodMessage(body.error) })
    return
  }

  const data = body.data
  const isPhone = data.category === 'NEW_PHONE' || data.category === 'USED_PHONE'
  const imei = data.imei?.trim() || ''

  if (isPhone && imei && imei.length < 5) {
    res.status(400).json({ error: 'IMEI looks too short' })
    return
  }

  try {
    const created = await prisma.$transaction(async (tx) => {
      const prefix =
        data.category === 'NEW_PHONE'
          ? 'NP'
          : data.category === 'USED_PHONE'
            ? 'UP'
            : data.category === 'SPARE'
              ? 'SP'
              : 'AC'
      const base =
        data.sku?.trim() ||
        `${prefix}-${data.brand.replace(/\W/g, '').slice(0, 4).toUpperCase()}-${(data.model || data.name)
          .replace(/\W/g, '')
          .slice(0, 6)
          .toUpperCase()}-${Date.now().toString(36).slice(-4).toUpperCase()}`
      const sku = await uniqueSku(tx, base)

      const purchasePrice = round2(data.purchasePrice ?? data.mrp ?? 0)
      const sellPrice = round2(data.sellPrice ?? 0)

      const product = await tx.product.create({
        data: {
          sku,
          name: data.name,
          brand: data.brand,
          model: data.model,
          category: data.category,
          taxPercent: data.taxPercent,
          mrp: data.mrp,
          purchasePrice: purchasePrice || null,
          sellPrice: sellPrice || null,
          reorderLevel: data.reorderLevel,
          location: data.location,
          ram: data.ram,
          rom: data.rom,
          color: data.color,
          network: data.network,
          processor: data.processor,
          spareType: data.spareType,
          spareGrade: data.spareGrade,
          specNote: data.specNote,
          stockQty: isPhone && imei ? 1 : 0,
        },
      })

      if (isPhone && imei) {
        const unit = await intakePhoneUnit(tx, {
          imei,
          productId: product.id,
          cost: purchasePrice,
          suggestedSellPrice: sellPrice || null,
          color: data.color,
        })
        await tx.phoneEvent.create({
          data: {
            phoneUnitId: unit.id,
            type: PhoneEventType.PURCHASED,
            note: 'Added from stock products',
            createdBy: req.user?.id,
          },
        })
      }

      return product
    })
    res.status(201).json(created)
  } catch (e) {
    res.status(409).json({ error: e instanceof Error ? e.message : 'Could not create product' })
  }
})

productsRouter.patch('/:id', async (req, res) => {
  const body = z
    .object({
      name: z.string().min(1).optional(),
      brand: z.string().min(1).optional(),
      model: z.string().optional(),
      taxPercent: z.number().nonnegative().optional(),
      mrp: z.number().nonnegative().nullable().optional(),
      purchasePrice: z.number().nonnegative().nullable().optional(),
      sellPrice: z.number().nonnegative().nullable().optional(),
      reorderLevel: z.number().int().nonnegative().optional(),
      location: z.string().optional(),
      active: z.boolean().optional(),
      ram: z.string().nullable().optional(),
      rom: z.string().nullable().optional(),
      color: z.string().nullable().optional(),
      network: z.string().nullable().optional(),
      processor: z.string().nullable().optional(),
      spareType: z.string().nullable().optional(),
      spareGrade: z.string().nullable().optional(),
      specNote: z.string().nullable().optional(),
    })
    .safeParse(req.body)

  if (!body.success) {
    res.status(400).json({ error: zodMessage(body.error) })
    return
  }

  try {
    const updated = await prisma.product.update({
      where: { id: req.params.id },
      data: body.data,
    })
    res.json(updated)
  } catch {
    res.status(404).json({ error: 'Product not found' })
  }
})
