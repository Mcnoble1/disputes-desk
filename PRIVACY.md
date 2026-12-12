# Disputes Desk privacy policy

Last updated: 12 December 2026

Disputes Desk is a Forge app for Jira Service Management. It runs entirely on Atlassian's Forge platform. The developer does not operate any servers, databases or analytics, and receives no data from your site.

## What the app stores, and where

All data stays inside your Atlassian site:

- **Chargeback details:** scheme, reason code, amount, currency, ARN, merchant ID, merchant name, merchant email (if sent), transaction date and the **last four digits** of the card. They are stored as a property on the Jira work item. The app refuses full card numbers.
- **Evidence status and review history:** for each evidence item, whether it's received, waived or missing, with an optional note or file name, plus the Atlassian account ID of the person who changed it and when. The account ID of the person who marked a response ready is also stored. Like the chargeback details, these live on the work item.
- **App settings:** the chosen service space and the site's intake secret, kept in Forge storage. The secret is encrypted.

The app also creates Jira Service Management requests and comments on your site, as described in its documentation.

## What leaves your site

Nothing. The app makes no requests to services outside Atlassian. The Rovo agent runs within Atlassian Rovo under Atlassian's own terms.

## Deleting data

Uninstalling the app removes its Forge storage. Chargeback data on work items is deleted when you delete those work items.

## Contact

Questions: open an issue on the project's GitHub repository, or use the contact listed on the Devpost project page.
