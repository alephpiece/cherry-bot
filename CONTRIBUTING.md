# Contributing to Cherry Bot

First off, thanks for considering contributing! 🎉

## How Can I Contribute?

### Reporting Bugs

*   **Ensure the bug was not already reported** by searching on GitHub under [Issues](https://github.com/YOUR_ORG/YOUR_REPO/issues).
*   If you're unable to find an open issue addressing the problem, [open a new one](https://github.com/YOUR_ORG/YOUR_REPO/issues/new). Be sure to include a **title and clear description**, as much relevant information as possible, and a **code sample** or an **executable test case** demonstrating the expected behavior that is not occurring.

### Suggesting Enhancements

*   Open an issue with the tag `enhancement`.
*   Provide a clear description of the enhancement, why it's needed, and potential implementation ideas.

### Pull Requests

1.  Fork the repo and create your branch from `main`.
2.  If you've added code that should be tested, add tests.
3.  If you've changed APIs, update the documentation.
4.  Ensure the test suite passes (`npm test`).
5.  Make sure your code lints (`npm run lint`).
6.  Issue that pull request!

## Development Setup

1.  **Follow Probot's Development Guide:** Start by reading [Probot's guide on developing an app](https://probot.github.io/docs/development/).
2.  **Clone the repo:** `git clone https://github.com/YOUR_ORG/YOUR_REPO.git`
3.  **Install dependencies:** `npm install`
4.  **Set up environment variables:** Copy `.env.example` to `.env` and fill in your GitHub App credentials (APP_ID, WEBHOOK_SECRET, PRIVATE_KEY). If using AI features, also set `OPENAI_API_KEY` and optionally `OPENAI_BASE_URL`.
5.  **Run the app:** `npm run dev`

## Code Style

Please follow the existing code style. Run `npm run lint` to check and `npm run format` to automatically format your code according to Prettier rules before committing.

## License

By contributing, you agree that your contributions will be licensed under its Apache-2.0 License.
