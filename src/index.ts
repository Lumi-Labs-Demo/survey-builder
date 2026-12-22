import { Worker } from '@notionhq/workers'
const worker = new Worker()
export default worker
worker.customBlock('surveyBuilder', {
  path: './blocks/hello-world', command: 'npx vite build', output: 'dist',
  name: 'Survey Builder', description: 'Create surveys, collect workspace responses, and analyze results.',
  icon: {type:'emoji',emoji:'📋'}, slashCommand:'survey-builder', version:1,
  grants: [
    {action:'page.read',resource:['data_source:surveys','data_source:responses']},
    {action:'page.insert',resource:['data_source:surveys','data_source:responses']},
    {action:'page.update',resource:'data_source:surveys'},
    {action:'page.archive',resource:'data_source:surveys'},
  ],
  dataSources: {
    surveys: {name:'Surveys',properties:{name:{name:'Name',type:'title'},draft:{name:'Draft',type:'rich_text'},published:{name:'Published snapshot',type:'rich_text'},active:{name:'Published',type:'checkbox'}}},
    responses: {name:'Responses',properties:{name:{name:'Name',type:'title'},survey:{name:'Survey ID',type:'rich_text'},answers:{name:'Answers',type:'rich_text'},submitted:{name:'Submitted',type:'date'}}},
  },
})
