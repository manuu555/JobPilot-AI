import type { JobSourceType } from '../models/types.js';
import type { JobSourceConnector } from './types.js';
import { GreenhouseConnector } from './greenhouseConnector.js';
import { LeverConnector } from './leverConnector.js';
import { AshbyConnector } from './ashbyConnector.js';
import { SmartRecruitersConnector } from './smartRecruitersConnector.js';
import { RemotiveConnector } from './remotiveConnector.js';
import { ArbeitnowConnector } from './arbeitnowConnector.js';
import { CustomFeedConnector } from './customFeedConnector.js';
import { DemoMockConnector } from './demoMockConnector.js';

const connectors: Record<JobSourceType, JobSourceConnector> = {
  greenhouse: new GreenhouseConnector(),
  lever: new LeverConnector(),
  ashby: new AshbyConnector(),
  smartrecruiters: new SmartRecruitersConnector(),
  remotive: new RemotiveConnector(),
  arbeitnow: new ArbeitnowConnector(),
  custom_feed: new CustomFeedConnector(),
  demo_mock: new DemoMockConnector(),
};

export function getConnector(type: JobSourceType): JobSourceConnector {
  const connector = connectors[type];
  if (!connector) {
    throw new Error(`Unsupported job source connector type: ${type}`);
  }
  return connector;
}

export function listSupportedConnectorTypes(): Array<{
  type: JobSourceType;
  label: string;
  endpointTemplate: string;
  supportsPublicApi: boolean;
}> {
  return [
    {
      type: 'remotive',
      label: 'Remotive Official Public Jobs API (Live, No Key)',
      endpointTemplate: 'https://remotive.com/api/remote-jobs?category={category}&limit=40',
      supportsPublicApi: true,
    },
    {
      type: 'arbeitnow',
      label: 'Arbeitnow Official Public Jobs API (Live, No Key)',
      endpointTemplate: 'https://www.arbeitnow.com/api/job-board-api',
      supportsPublicApi: true,
    },
    {
      type: 'greenhouse',
      label: 'Greenhouse Public Job Board API',
      endpointTemplate: 'https://boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true',
      supportsPublicApi: true,
    },
    {
      type: 'lever',
      label: 'Lever Public Postings API',
      endpointTemplate: 'https://api.lever.co/v0/postings/{company}?mode=json',
      supportsPublicApi: true,
    },
    {
      type: 'ashby',
      label: 'Ashby Public Job Board API',
      endpointTemplate: 'https://api.ashbyhq.com/posting-api/job-board/{slug}',
      supportsPublicApi: true,
    },
    {
      type: 'smartrecruiters',
      label: 'SmartRecruiters Public Postings API',
      endpointTemplate: 'https://api.smartrecruiters.com/v1/companies/{company}/postings',
      supportsPublicApi: true,
    },
    {
      type: 'custom_feed',
      label: 'Authorized Career JSON Feed',
      endpointTemplate: 'https://careers.example.com/jobs.json',
      supportsPublicApi: true,
    },
    {
      type: 'demo_mock',
      label: 'Sample Dev/Test Mock Connector (Non-Live)',
      endpointTemplate: 'internal://demo-mock',
      supportsPublicApi: false,
    },
  ];
}
