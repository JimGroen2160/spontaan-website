import {defineArrayMember, defineField, defineType} from 'sanity'
import {imageGlowField} from './imageGlow'
import {managedImageField} from './managedImage'

const reference = defineArrayMember({type: 'reference', to: [{type: 'repertoireItem'}]})

export const repertoirePage = defineType({
  name: 'repertoirePage',
  title: 'Pagina Muziek en repertoire',
  type: 'document',
  fields: [
    defineField({name: 'title', title: 'Interne titel', type: 'string', initialValue: 'Muziek en repertoire', validation: (rule) => rule.required().max(96)}),
    defineField({name: 'isTestData', title: 'Testdata', type: 'boolean', hidden: true, readOnly: true, initialValue: false}),
    defineField({name: 'repertoirePending', title: 'Repertoire nog niet gepubliceerd', type: 'boolean', initialValue: false}),
    defineField({name: 'heroTitle', title: 'Hero-titel', type: 'string', validation: (rule) => rule.required().max(96)}),
    defineField({name: 'heroSubtitle', title: 'Hero-ondertitel', type: 'text', rows: 2, validation: (rule) => rule.required().max(220)}),
    managedImageField({name: 'heroImage', title: 'Hero-afbeelding', required: true, altRequired: false, initialGlow: 'normal'}),
    defineField({name: 'heroImageAlt', title: 'Alt-tekst hero-afbeelding', type: 'string', validation: (rule) => rule.required().max(160)}),

    defineField({
      name: 'heroGlow',
      title: 'Gloed over foto',
      type: 'string',
      description:
        'Kies hoe sterk de gekleurde gloed over de grote foto moet zijn.',
      initialValue: 'normal',
      options: {
        list: [
          {title: 'Geen', value: 'none'},
          {title: 'Licht', value: 'light'},
          {title: 'Normaal', value: 'normal'},
          {title: 'Sterk', value: 'strong'},
        ],
        layout: 'radio',
      },
      validation: (rule) => rule.required(),
    }),

defineField({name: 'featuredItem', title: 'Uitgelicht lied', type: 'reference', to: [{type: 'repertoireItem'}], validation: (rule) => rule.custom((value, context) => context.document?.repertoirePending === true || Boolean(value) || 'Verplicht bij gevuld repertoire')}),
    managedImageField({name: 'featuredImage', title: 'Afbeelding uitgelicht lied', required: true, altRequired: false}),
    defineField({name: 'featuredImageAlt', title: 'Alt-tekst uitgelichte afbeelding', type: 'string', validation: (rule) => rule.required().max(160)}),
    imageGlowField({name: 'featuredImageGlow'}),
    defineField({name: 'worldsTitle', title: 'Titel muzikale werelden', type: 'string', validation: (rule) => rule.required().max(120)}),
    defineField({name: 'worldsIntro', title: 'Inleiding muzikale werelden', type: 'text', rows: 2, validation: (rule) => rule.required().max(300)}),
    defineField({
      name: 'worlds', title: 'Muzikale werelden', type: 'array',
      of: [defineArrayMember({
        name: 'repertoireWorld', title: 'Muzikale wereld', type: 'object',
        fields: [
          defineField({name: 'number', title: 'Nummer', type: 'string', validation: (rule) => rule.required().max(3)}),
          defineField({name: 'title', title: 'Titel', type: 'string', validation: (rule) => rule.required().max(80)}),
          defineField({name: 'description', title: 'Beschrijving', type: 'text', rows: 2, validation: (rule) => rule.required().max(220)}),
          managedImageField({name: 'image', title: 'Afbeelding', required: true, altRequired: false}),
          defineField({name: 'imageAlt', title: 'Alt-tekst afbeelding', type: 'string', validation: (rule) => rule.required().max(160)}),
          imageGlowField(),
          defineField({name: 'items', title: 'Liederen', type: 'array', of: [reference], validation: (rule) => rule.custom((value, context) => context.document?.repertoirePending === true || (Array.isArray(value) && value.length > 0) || 'Selecteer minimaal een lied')}),
        ],
      })],
      validation: (rule) => rule.custom((value, context) => context.document?.repertoirePending === true || (Array.isArray(value) && value.length === 3) || 'Onvolledige selectie'),
    }),
    defineField({name: 'processTitle', title: 'Titel werkproces', type: 'string', validation: (rule) => rule.required().max(120)}),
    defineField({
      name: 'processSteps', title: 'Stappen werkproces', type: 'array',
      of: [defineArrayMember({
        name: 'processStep', title: 'Processtap', type: 'object',
        fields: [
          defineField({name: 'title', title: 'Titel', type: 'string', validation: (rule) => rule.required().max(60)}),
          defineField({name: 'description', title: 'Beschrijving', type: 'text', rows: 2, validation: (rule) => rule.required().max(220)}),
        ],
      })],
      validation: (rule) => rule.custom((value, context) => context.document?.repertoirePending === true || (Array.isArray(value) && value.length === 4) || 'Onvolledige selectie'),
    }),
    defineField({name: 'selectionTitle', title: 'Titel repertoireselectie', type: 'string', validation: (rule) => rule.required().max(120)}),
    defineField({name: 'selectionItems', title: 'Repertoireselectie', type: 'array', of: [reference], validation: (rule) => rule.custom((value, context) => context.document?.repertoirePending === true || (Array.isArray(value) && value.length > 0) || 'Selecteer minimaal een lied')}),
    defineField({name: 'quote', title: 'Citaat', type: 'text', rows: 2, validation: (rule) => rule.custom((value, context) => context.document?.repertoirePending === true || Boolean(value) || 'Verplicht bij gevuld repertoire').max(280)}),
    defineField({name: 'quoteAttribution', title: 'Bron citaat', type: 'string', validation: (rule) => rule.custom((value, context) => context.document?.repertoirePending === true || Boolean(value) || 'Verplicht bij gevuld repertoire').max(100)}),
    managedImageField({name: 'quoteImage', title: 'Afbeelding bij citaat', required: true, altRequired: false}),
    defineField({name: 'quoteImageAlt', title: 'Alt-tekst citaatafbeelding', type: 'string', validation: (rule) => rule.required().max(160)}),
    imageGlowField({name: 'quoteImageGlow'}),
    defineField({name: 'ctaEyebrow', title: 'Bovenregel CTA', type: 'string', validation: (rule) => rule.required().max(80)}),
    defineField({name: 'ctaTitle', title: 'Titel CTA', type: 'string', validation: (rule) => rule.required().max(120)}),
    defineField({name: 'ctaText', title: 'Tekst CTA', type: 'text', rows: 2, validation: (rule) => rule.required().max(280)}),
    defineField({name: 'primaryButtonLabel', title: 'Tekst primaire knop', type: 'string', validation: (rule) => rule.required().max(48)}),
    defineField({name: 'primaryButtonLink', title: 'Link primaire knop', type: 'url', validation: (rule) => rule.required().uri({scheme: ['http', 'https'], allowRelative: true})}),
    defineField({name: 'secondaryButtonLabel', title: 'Tekst secundaire knop', type: 'string', validation: (rule) => rule.required().max(48)}),
    defineField({name: 'secondaryButtonLink', title: 'Link secundaire knop', type: 'url', validation: (rule) => rule.required().uri({scheme: ['http', 'https'], allowRelative: true})}),
  ],
  preview: {select: {title: 'title', subtitle: 'heroSubtitle', media: 'heroImage'}},
})
