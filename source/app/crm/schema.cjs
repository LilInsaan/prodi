// The built-in fields of each object. The interface, the tools and field history all read labels and types from here.

const lifecycleStages = [
  ['subscriber', 'Subscriber'],
  ['lead', 'Lead'],
  ['mql', 'Interested'],
  ['sql', 'Qualified'],
  ['opportunity', 'Opportunity'],
  ['customer', 'Customer'],
  ['evangelist', 'Advocate'],
  ['other', 'Other'],
  ['none', 'Contact'],
];
const leadStatuses = [
  ['new', 'New'],
  ['attempting', 'Attempting to contact'],
  ['connected', 'Connected'],
  ['open_deal', 'Open deal'],
  ['unqualified', 'Unqualified'],
  ['bad_timing', 'Bad timing'],
];
const sources = [
  ['website', 'Website'],
  ['referral', 'Referral'],
  ['outbound', 'Outbound'],
  ['event', 'Event'],
  ['partner', 'Partner'],
  ['social', 'Social'],
  ['conference', 'Conference'],
  ['meetup', 'Meetup'],
  ['introduced', 'Introduced by someone'],
  ['linkedin', 'LinkedIn'],
  ['whatsapp', 'WhatsApp'],
  ['cold_email', 'Cold email'],
  ['cold_call', 'Cold call'],
  ['work', 'Work'],
  ['school', 'School or course'],
  ['community', 'Online community'],
  ['content', 'My content or podcast'],
  ['customer', 'Existing customer'],
  ['walk_in', 'Walked in'],
  ['friend', 'Friend or family'],
  ['other', 'Other'],
];
const relationships = [
  ['prospect', 'Prospect'],
  ['customer', 'Customer'],
  ['partner', 'Partner'],
  ['investor', 'Investor'],
  ['mentor', 'Mentor'],
  ['advisor', 'Advisor'],
  ['colleague', 'Colleague'],
  ['team', 'Team member'],
  ['candidate', 'Candidate'],
  ['vendor', 'Vendor or supplier'],
  ['press', 'Press or media'],
  ['friend', 'Friend'],
  ['family', 'Family'],
  ['other', 'Other'],
];
const companySizes = [
  ['1-10', '1 to 10 people'],
  ['11-50', '11 to 50 people'],
  ['51-200', '51 to 200 people'],
  ['201-1000', '201 to 1,000 people'],
  ['1001-5000', '1,001 to 5,000 people'],
  ['5001-10000', '5,001 to 10,000 people'],
  ['10001+', 'Over 10,000 people'],
];
const revenueRanges = [
  ['under-1m', 'Under 1M'],
  ['1m-10m', '1M to 10M'],
  ['10m-50m', '10M to 50M'],
  ['50m-100m', '50M to 100M'],
  ['100m-500m', '100M to 500M'],
  ['500m-1b', '500M to 1B'],
  ['over-1b', 'Over 1B'],
];
const fundingStages = [
  ['bootstrapped', 'Bootstrapped'],
  ['pre_seed', 'Pre-seed'],
  ['seed', 'Seed'],
  ['series_a', 'Series A'],
  ['series_b', 'Series B'],
  ['series_c_plus', 'Series C or later'],
  ['private_equity', 'Private equity backed'],
  ['public', 'Public'],
  ['acquired', 'Acquired'],
  ['not_applicable', 'Not applicable'],
];
const priorities = [
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
];
const currencies = ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'NZD', 'CNY', 'HKD', 'SGD', 'INR', 'AED', 'SAR', 'KWD', 'QAR', 'BHD', 'OMR', 'JOD', 'EGP', 'TRY', 'ILS', 'ZAR', 'NGN', 'KES', 'MAD', 'PKR', 'BDT', 'IDR', 'MYR', 'THB', 'VND', 'PHP', 'KRW', 'BRL', 'MXN', 'ARS', 'CLP', 'COP', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'RUB', 'UAH'].map((code) => [code, code]);

const option = (pairs) => pairs.map(([value, label]) => ({ value, label }));

const fields = {
  contacts: [
    { key: 'first_name', label: 'First name', type: 'text' },
    { key: 'last_name', label: 'Last name', type: 'text' },
    { key: 'email', label: 'Email', type: 'email' },
    { key: 'phone', label: 'Phone', type: 'phone' },
    { key: 'job_title', label: 'Job title', type: 'text' },
    { key: 'company_id', label: 'Company', type: 'company' },
    { key: 'lifecycle_stage', label: 'Lifecycle stage', type: 'select', options: option(lifecycleStages) },
    { key: 'relationship', label: 'Who they are', type: 'select', options: option(relationships) },
    { key: 'lead_status', label: 'Lead status', type: 'select', options: option(leadStatuses) },
    { key: 'source', label: 'Where we met', type: 'select', options: option(sources) },
    { key: 'met_detail', label: 'Met at', type: 'text' },
    { key: 'owner_id', label: 'Owner', type: 'user' },
    { key: 'city', label: 'City', type: 'text' },
    { key: 'country', label: 'Country', type: 'text' },
    { key: 'linkedin', label: 'LinkedIn', type: 'social', network: 'linkedin' },
    { key: 'photo', label: 'Photo', type: 'photo', hidden: true },
  ],
  companies: [
    { key: 'name', label: 'Name', type: 'text', required: true, group: 'main' },
    { key: 'domain', label: 'Website', type: 'domain', group: 'main' },
    { key: 'company_type', label: 'Type', type: 'text', group: 'main' },
    { key: 'industry', label: 'Industry', type: 'text', group: 'main' },
    { key: 'lifecycle_stage', label: 'Lifecycle stage', type: 'select', options: option(lifecycleStages), group: 'main' },
    { key: 'owner_id', label: 'Owner', type: 'user', group: 'main' },
    { key: 'size', label: 'Employees', type: 'select', options: option(companySizes), group: 'profile' },
    { key: 'revenue', label: 'Annual revenue', type: 'select', options: option(revenueRanges), group: 'profile' },
    { key: 'founded', label: 'Founded', type: 'number', integer: true, min: 1800, max: 2100, group: 'profile' },
    { key: 'funding_stage', label: 'Funding stage', type: 'select', options: option(fundingStages), group: 'profile' },
    { key: 'description', label: 'About', type: 'long_text', group: 'profile' },
    { key: 'email', label: 'Email', type: 'email', group: 'reach' },
    { key: 'phone', label: 'Phone', type: 'phone', group: 'reach' },
    { key: 'address', label: 'Address', type: 'text', group: 'reach' },
    { key: 'city', label: 'City', type: 'text', group: 'reach' },
    { key: 'country', label: 'Country', type: 'text', group: 'reach' },
    { key: 'linkedin', label: 'LinkedIn', type: 'social', network: 'linkedin', group: 'reach' },
    { key: 'x_url', label: 'X', type: 'social', network: 'x', group: 'reach' },
    { key: 'instagram', label: 'Instagram', type: 'social', network: 'instagram', group: 'reach' },
    { key: 'facebook', label: 'Facebook', type: 'social', network: 'facebook', group: 'reach' },
    { key: 'photo', label: 'Photo', type: 'photo', hidden: true },
  ],
  deals: [
    { key: 'name', label: 'Name', type: 'text', required: true },
    { key: 'amount', label: 'Amount', type: 'money' },
    { key: 'currency', label: 'Currency', type: 'select', options: option(currencies) },
    { key: 'stage_id', label: 'Stage', type: 'stage' },
    { key: 'close_date', label: 'Close date', type: 'date' },
    { key: 'company_id', label: 'Company', type: 'company' },
    { key: 'owner_id', label: 'Owner', type: 'user' },
    { key: 'priority', label: 'Priority', type: 'select', options: option(priorities) },
  ],
};

const customTypes = ['text', 'long_text', 'number', 'money', 'date', 'select', 'checkbox', 'url', 'email', 'phone'];
const objects = { contacts: 'contact', companies: 'company', deals: 'deal' };
const lifecycleOrder = lifecycleStages.map(([value]) => value);

module.exports = { relationships, sources, fields, customTypes, objects, lifecycleOrder, lifecycleStages, leadStatuses };
